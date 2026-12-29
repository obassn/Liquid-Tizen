// Adds the icon and the version details to the Windows program.
import {readFileSync,writeFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {createRequire} from "node:module";
const require=createRequire(new URL("../app/package.json",import.meta.url));
const {NtExecutable,NtExecutableResource}=await import(pathToFileURL(require.resolve("pe-library")).href);
const ResEdit=await import(pathToFileURL(require.resolve("resedit")).href);
const [,,file,version]=process.argv,exe=NtExecutable.from(readFileSync(file)),res=NtExecutableResource.from(exe);
const icon=ResEdit.Data.IconFile.from(readFileSync(new URL("../installer/setup.ico",import.meta.url)));
ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries,1,1033,icon.icons.map(i=>i.data));
const [a,b,c]=version.split(".").map(Number),info=ResEdit.Resource.VersionInfo.createEmpty();
info.setFileVersion(a,b,c,0,1033);info.setProductVersion(a,b,c,0,1033);
info.setStringValues({lang:1033,codepage:1200},{ProductName:"Clean Home Setup",FileDescription:"Clean Home Setup",OriginalFilename:"CleanHomeSetup-Windows.exe"});
info.outputToResourceEntries(res.entries);
res.outputResource(exe);
writeFileSync(file,Buffer.from(exe.generate()));
