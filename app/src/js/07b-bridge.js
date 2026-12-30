  // Direct requests from the TV. No LAN service or background PC process.
  async function talk(payload){
    if(!CONFIG.smartthings || !CONFIG.smartthings.token)return {error:"Connect SmartThings in Devices first."};
    return stDirect(payload);
  }
