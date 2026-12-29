package main

// Home-button and startup helpers that do not need Vetro.
//
// On Tizen 5.5 retail there is no way to rebind the physical Home button or set a boot app without
// root: the button is routed by a rule in a root-only database, not by a vconf key. The only thing
// a signed app can do from the PC is launch itself with the whitelisted "0 was_execute" command.
// That is the "watcher" idea: relaunch the launcher on demand, or on a loop, instead of a true
// remap. The Home guide in the UI explains the honest options; this just does the launch.

import (
	"errors"
	"fmt"
	"time"
)

// launchApp opens the launcher on the TV with the one launch command retail firmware allows.
func (s *server) launchApp(address string) (string, error) {
	if address == "" {
		return "", errors.New("Choose a TV first.")
	}
	c, _, err := s.dial(address)
	if err != nil {
		return "", fmt.Errorf("The TV is not reachable: %w", err)
	}
	defer c.Close()
	out, err := c.shell("0 was_execute "+appID, 10*time.Second, nil)
	if err != nil {
		return "", fmt.Errorf("The TV refused the launch: %w", err)
	}
	return "Sent. The launcher should be on screen now. " + out, nil
}
