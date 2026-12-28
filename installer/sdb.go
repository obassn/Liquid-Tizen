package main

// A small client for sdb, the service a Samsung TV opens in Developer Mode.
// It is adb's packet format with a different protocol version.

import (
	"bytes"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"net"
	"regexp"
	"strings"
	"time"
)

const (
	cmdCNXN = 0x4e584e43
	cmdOPEN = 0x4e45504f
	cmdOKAY = 0x59414b4f
	cmdWRTE = 0x45545257
	cmdCLSE = 0x45534c43
	cmdAUTH = 0x48545541
)

// The connection carries one stream at a time, which is all the setup needs.
type sdbConn struct {
	conn    net.Conn
	maxData int
	nextID  uint32
	caps    map[string]string
}

type sdbPacket struct {
	cmd, arg0, arg1 uint32
	data            []byte
}

type sdbStream struct {
	c             *sdbConn
	local, remote uint32
	pending       []byte
	closed        bool
	deadline      time.Time
}

func dialTV(address string) (*sdbConn, error) {
	conn, err := net.DialTimeout("tcp", address, 4*time.Second)
	if err != nil {
		return nil, err
	}
	c := &sdbConn{conn: conn, maxData: 4096}
	conn.SetDeadline(time.Now().Add(8 * time.Second))
	if err = c.send(cmdCNXN, 0x00100000, 0x00040000, []byte("host::\x00")); err != nil {
		conn.Close()
		return nil, err
	}
	p, err := c.read()
	if err != nil {
		conn.Close()
		if errors.Is(err, io.EOF) {
			return nil, errors.New("the TV closed the connection. The Host PC IP on the TV is probably not this computer")
		}
		return nil, fmt.Errorf("the TV did not answer: %w", err)
	}
	if p.cmd != cmdCNXN {
		conn.Close()
		return nil, errors.New("this device does not answer like a Samsung TV")
	}
	if n := int(p.arg1); n > 0 && n < c.maxData || n > c.maxData {
		c.maxData = min(n, 256*1024)
	}
	return c, nil
}

func (c *sdbConn) Close() { c.conn.Close() }

func (c *sdbConn) send(cmd, arg0, arg1 uint32, data []byte) error {
	var sum uint32
	for _, b := range data {
		sum += uint32(b)
	}
	head := make([]byte, 24, 24+len(data))
	for i, v := range []uint32{cmd, arg0, arg1, uint32(len(data)), sum, ^cmd} {
		binary.LittleEndian.PutUint32(head[i*4:], v)
	}
	_, err := c.conn.Write(append(head, data...))
	return err
}

func (c *sdbConn) read() (p sdbPacket, err error) {
	head := make([]byte, 24)
	if _, err = io.ReadFull(c.conn, head); err != nil {
		return
	}
	word := func(i int) uint32 { return binary.LittleEndian.Uint32(head[i*4:]) }
	p.cmd, p.arg0, p.arg1 = word(0), word(1), word(2)
	if word(5) != ^p.cmd || word(3) > 1<<20 {
		return p, errors.New("unexpected data from the TV")
	}
	p.data = make([]byte, word(3))
	_, err = io.ReadFull(c.conn, p.data)
	return
}

func (c *sdbConn) open(service string, wait time.Duration) (*sdbStream, error) {
	c.nextID++
	s := &sdbStream{c: c, local: c.nextID, deadline: time.Now().Add(wait)}
	c.conn.SetDeadline(s.deadline)
	if err := c.send(cmdOPEN, s.local, 0, []byte(service+"\x00")); err != nil {
		return nil, err
	}
	for {
		p, err := c.read()
		if err != nil {
			return nil, err
		}
		if p.arg1 != s.local {
			continue
		}
		if p.cmd == cmdOKAY {
			s.remote = p.arg0
			return s, nil
		}
		if p.cmd == cmdCLSE {
			return nil, fmt.Errorf("the TV refused %q", strings.SplitN(service, ":", 2)[0])
		}
	}
}

// next handles one packet that belongs to this stream and reports whether it was an acknowledgement.
func (s *sdbStream) next() (acked bool, err error) {
	for {
		p, err := s.c.read()
		if err != nil {
			return false, err
		}
		if p.arg1 != s.local {
			continue
		}
		switch p.cmd {
		case cmdOKAY:
			return true, nil
		case cmdWRTE:
			s.pending = append(s.pending, p.data...)
			return false, s.c.send(cmdOKAY, s.local, s.remote, nil)
		case cmdCLSE:
			s.closed = true
			return false, s.c.send(cmdCLSE, s.local, s.remote, nil)
		}
	}
}

func (s *sdbStream) Write(data []byte) (int, error) {
	written := 0
	for len(data) > 0 {
		n := min(len(data), s.c.maxData)
		if err := s.c.send(cmdWRTE, s.local, s.remote, data[:n]); err != nil {
			return written, err
		}
		for {
			acked, err := s.next()
			if err != nil {
				return written, err
			}
			if acked {
				break
			}
			if s.closed {
				return written, io.ErrClosedPipe
			}
		}
		written += n
		data = data[n:]
	}
	return written, nil
}

func (s *sdbStream) Read(p []byte) (int, error) {
	for len(s.pending) == 0 {
		if s.closed {
			return 0, io.EOF
		}
		if _, err := s.next(); err != nil {
			return 0, err
		}
	}
	n := copy(p, s.pending)
	s.pending = s.pending[n:]
	return n, nil
}

func (s *sdbStream) Close() {
	if !s.closed {
		s.closed = true
		s.c.send(cmdCLSE, s.local, s.remote, nil)
	}
}

// shell runs one command. Some TVs leave the stream open after "cmd_ret", so that also ends it.
func (c *sdbConn) shell(command string, wait time.Duration, progress func(string)) (string, error) {
	s, err := c.open("shell:"+command, wait)
	if err != nil {
		return "", err
	}
	defer s.Close()
	var out bytes.Buffer
	buf := make([]byte, 4096)
	for {
		n, err := s.Read(buf)
		out.Write(buf[:n])
		if progress != nil && n > 0 {
			progress(out.String())
		}
		if err == io.EOF || strings.Contains(out.String(), "cmd_ret:") {
			return out.String(), nil
		}
		if err != nil {
			return out.String(), err
		}
	}
}

func (c *sdbConn) capability() map[string]string {
	if c.caps != nil {
		return c.caps
	}
	c.caps = map[string]string{}
	s, err := c.open("capability:", 6*time.Second)
	if err != nil {
		return c.caps
	}
	defer s.Close()
	size := make([]byte, 2)
	if _, err = io.ReadFull(s, size); err != nil {
		return c.caps
	}
	body := make([]byte, binary.LittleEndian.Uint16(size))
	n, _ := io.ReadFull(s, body)
	for _, line := range strings.Split(string(body[:n]), "\n") {
		if k, v, ok := strings.Cut(strings.TrimSpace(line), ":"); ok {
			c.caps[k] = v
		}
	}
	return c.caps
}

var duidShape = regexp.MustCompile(`^(?:\d\.\d#)?[A-Za-z0-9]{10,64}$`)

func (c *sdbConn) duid() (string, error) {
	last := ""
	for try := 0; try < 3; try++ {
		out, err := c.shell("0 getduid", 6*time.Second, nil)
		if err != nil && out == "" {
			return "", err
		}
		for _, word := range strings.Fields(out) {
			if duidShape.MatchString(word) {
				return word, nil
			}
		}
		last = strings.TrimSpace(out)
		time.Sleep(700 * time.Millisecond)
	}
	return "", fmt.Errorf("the TV did not tell its device ID (%q)", last)
}

func (c *sdbConn) push(remote string, data []byte, progress func(done int)) error {
	s, err := c.open("sync:", 3*time.Minute+time.Duration(len(data)>>18)*time.Second)
	if err != nil {
		return err
	}
	defer s.Close()
	request := func(id string, value uint32, body []byte) error {
		head := make([]byte, 8, 8+len(body))
		copy(head, id)
		binary.LittleEndian.PutUint32(head[4:], value)
		_, err := s.Write(append(head, body...))
		return err
	}
	target := remote + ",33261"
	if err = request("SEND", uint32(len(target)), []byte(target)); err != nil {
		return err
	}
	const chunk = 32 * 1024
	for at := 0; at < len(data); at += chunk {
		part := data[at:min(at+chunk, len(data))]
		if err = request("DATA", uint32(len(part)), part); err != nil {
			return err
		}
		if progress != nil {
			progress(at + len(part))
		}
	}
	if err = request("DONE", uint32(time.Now().Unix()), nil); err != nil {
		return err
	}
	answer := make([]byte, 8)
	if _, err = io.ReadFull(s, answer); err != nil {
		return err
	}
	if string(answer[:4]) != "OKAY" {
		text := make([]byte, min(binary.LittleEndian.Uint32(answer[4:]), 500))
		io.ReadFull(s, text)
		return fmt.Errorf("the TV did not accept the file: %s", text)
	}
	return request("QUIT", 0, nil)
}

func (c *sdbConn) uploadFolder() string {
	if path := c.capability()["sdk_toolpath"]; strings.HasPrefix(path, "/") {
		return strings.TrimRight(path, "/")
	}
	return "/home/owner/share/tmp/sdk_tools"
}

var installFailed = regexp.MustCompile(`(?i)failed\s*\[([^\]]*)\](?:,?\s*reason:?\s*([^\r\n]*))?`)

// install sends the signed package and runs the installer on the TV. A nil error with done=false means
// the TV gave an answer that says neither yes nor no.
func (c *sdbConn) install(appID string, wgt []byte, report func(percent int, text string)) (done bool, output string, err error) {
	path := c.uploadFolder() + "/setup.wgt"
	last := -1
	err = c.push(path, wgt, func(sent int) {
		if p := sent * 100 / len(wgt); p != last {
			last = p
			report(p/2, "Copying to the TV")
		}
	})
	if err != nil {
		return false, "", err
	}
	defer c.shell(`0 rmfile "`+path+`"`, 8*time.Second, nil)
	step := regexp.MustCompile(`\[(\d{1,3})\]`)
	pkg, _, _ := strings.Cut(appID, ".")
	output, err = c.shell("0 vd_appinstall "+pkg+" "+path, 4*time.Minute, func(text string) {
		if m := step.FindAllStringSubmatch(text, -1); m != nil {
			var p int
			fmt.Sscan(m[len(m)-1][1], &p)
			if p <= 100 {
				report(50+p/2, "Installing")
			}
		}
	})
	if m := installFailed.FindStringSubmatch(output); m != nil {
		return false, output, explainFailure(m[1], strings.TrimSpace(m[2]))
	}
	if err != nil {
		return false, output, err
	}
	low := strings.ToLower(output)
	return strings.Contains(low, "install completed") || strings.Contains(low, "successfully") || strings.Contains(low, "key[end] val[ok]"), output, nil
}

func explainFailure(code, reason string) error {
	low := strings.ToLower(reason)
	switch {
	case strings.Contains(low, "author certificate not match"):
		return errors.New("A version signed with another certificate is already on the TV. Delete the app on the TV, then install again.")
	case strings.Contains(low, "certificate"):
		return errors.New("The TV did not accept the certificate. Make a new certificate for this TV and try again.")
	case strings.Contains(low, "privilege"):
		return errors.New("This app asks for rights that Samsung gives only to its partners. A TV does not accept it with a free certificate.")
	case reason == "":
		return fmt.Errorf("The TV refused the app (code %s). Its Tizen version may be too old.", code)
	}
	return fmt.Errorf("The TV refused the app: %s (code %s)", reason, code)
}
