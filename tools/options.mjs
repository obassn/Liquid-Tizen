// Prints the lists the setup program shares with the TV app.
import {readFileSync} from "node:fs";
const read=f=>readFileSync(new URL("../app/src/js/"+f,import.meta.url),"utf8");
const languages=new Function(read("00-a-language.js").match(/var LANGUAGES=.*;/)[0]+"return LANGUAGES")();
const {watchCountries,weatherSources}=new Function("window",read("00-catalog.js")+";return {watchCountries,weatherSources}")({});
console.log(JSON.stringify({languages:Object.entries(languages),countries:watchCountries,weather:weatherSources}));
