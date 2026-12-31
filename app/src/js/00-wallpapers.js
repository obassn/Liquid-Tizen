// Built-in backgrounds first, then the photo library as [Bing photo id, name] per category.
const wallpaperCatalog=(function(){
  // A 4K photo on a 1080p interface costs four times the memory for no visible gain.
  const size=Math.max(innerWidth,innerHeight)*devicePixelRatio>1920?"UHD":"1920x1080";
  const list=[
    {"id":"daily","name":"Daily","still":true,"file":"wallpapers/default.jpg"},
    {"id":"eclipse","name":"Solar Eclipse","live":true},
    {"id":"tidal","name":"Tidal Lines","live":true},
    {"id":"glow","name":"Firefly Valley","live":true},
    {"id":"dunes","name":"Amber Dunes","live":true},
    {"name":"Polar Lights","id":"polar","live":true},
    {"name":"Alpine Dusk","id":"alpine","live":true},
    {"name":"Iris Silk","id":"iris","live":true},
    {"name":"Coral Drift","id":"ember","live":true},
    {"name":"Blue Lagoon","id":"reef","live":true},
    {"id":"maple","name":"Dawn Ridge","file":"wallpapers/default.jpg"},
    {"id":"off","name":"Minimal"}
  ];
  const photos=photoLibrary;
  for(const [category,items] of Object.entries(photos))for(const [id,name] of items){
    const url="https://www.bing.com/th?id=OHR."+id+"_";
    list.push({id:"bing-"+id,name,category,still:true,file:url+size+".jpg",preview:url+"1920x1080.jpg",thumb:url+"UHD.jpg&w=384&h=216&c=7"});
  }
  list.photoSize=size;
  return list;
})();
