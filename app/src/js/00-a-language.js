// The text in these files is English. The build wraps every phrase listed in lang/en.json in T(),
// and index.html loads one file from lang/ before this script. T() returns the English text when a
// translation is missing.
var LANGUAGES={en:"English",bg:"Български",cs:"Čeština",da:"Dansk",de:"Deutsch",et:"Eesti",el:"Ελληνικά",es:"Español",fr:"Français",hr:"Hrvatski",it:"Italiano",lv:"Latviešu",lt:"Lietuvių",hu:"Magyar",nl:"Nederlands",no:"Norsk",pl:"Polski",pt:"Português",ro:"Română",sk:"Slovenčina",sl:"Slovenščina",sr:"Srpski",fi:"Suomi",sv:"Svenska",tr:"Türkçe",uk:"Українська"};
var WORDS=window.TV_WORDS||{},LANG=window.TV_LANG||"en",LOCALE=LANG==="en"?"en-GB":LANG==="no"?"nb":LANG==="sr"?"sr-Latn":LANG;
var CAPITALS=null;
function T(text){
  if(WORDS[text])return WORDS[text];
  if(text.length<3||text!==text.toUpperCase())return text;
  if(!CAPITALS){CAPITALS={};for(var k in WORDS)CAPITALS[k.toUpperCase()]=WORDS[k].toLocaleUpperCase(LOCALE);}
  return CAPITALS[text]||text;
}
// The few texts written directly in index.html.
if(LANG!=="en")(function(){
  var walker=document.createTreeWalker(document.getElementById("stage"),NodeFilter.SHOW_TEXT),node;
  while((node=walker.nextNode()))if(!/^(SCRIPT|STYLE)$/.test(node.parentNode.nodeName)&&node.data.trim())
    node.data=node.data.split(/(\u00a0|\s{2,}|　| · |[←→↑↓↩])/).map(function(part){var word=part.trim();return word?part.replace(word,T(word)):part;}).join("");
})();
function languageCode(){return LANG;}
function countryName(code){return (window.TV_REGIONS||{})[code]||code;}
function languageName(code){return LANGUAGES[code]||{ja:"日本語",is:"Íslenska"}[code]||code;}
function raw(names){return names;} // names that are stored or compared stay English
