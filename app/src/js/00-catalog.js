// The setup program writes config.js. Everything in it is a starting value; the TV settings win afterwards.
var CONFIG=window.TV_CONFIG||{};
var APP_NAME=CONFIG.name||"Clean Home";
const marketNames={AAPL:'Apple',MSFT:'Microsoft',NVDA:'Nvidia',GOOGL:'Alphabet',AMZN:'Amazon',TSLA:'Tesla',META:'Meta','SAP.DE':'SAP','SIE.DE':'Siemens','^GDAXI':'DAX','^GSPC':'S&P 500','^IXIC':'Nasdaq','^FTSE':'FTSE 100','^STOXX50E':'Euro Stoxx 50'};
// Countries JustWatch covers and this app offers for "Where to watch".
var watchCountries="AR AU AT BE BR BG CA CL CO HR CZ DK EC EE FI FR DE GR HK HU IS IN ID IE IL IT JP LV LT MY MX NL NZ NO PE PH PL PT RO RS SG SK SI ZA KR ES SE CH TW TH TR UA GB US".split(" ");
// Open-Meteo combines the national weather services; "Automatic" picks the best one for the place.
var weatherSources=[["","Automatic"],["ecmwf_ifs025","ECMWF"],["icon_seamless","DWD ICON"],["gfs_seamless","NOAA GFS"],["meteofrance_seamless","Météo-France"],["metno_seamless","MET Norway"],["ukmo_seamless","UK Met Office"],["knmi_seamless","KNMI"],["jma_seamless","JMA"],["gem_seamless","Environment Canada"]];
