/* CYBERDECK_SHA256_V1 */
(function(){
  'use strict';
  function fallback(buffer){
    const bytes=new Uint8Array(buffer),words=[],bitLength=bytes.length*8;
    for(let i=0;i<bytes.length;i++)words[i>>2]|=bytes[i]<<(24-(i%4)*8);
    words[bitLength>>5]|=0x80<<(24-bitLength%32);words[((bitLength+64>>9)<<4)+15]=bitLength;
    const K=[0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
    let H=[0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    const r=(x,n)=>(x>>>n)|(x<<(32-n));
    for(let i=0;i<words.length;i+=16){const w=new Array(64);for(let j=0;j<16;j++)w[j]=words[i+j]|0;for(let j=16;j<64;j++){const a=w[j-15],b=w[j-2],s0=r(a,7)^r(a,18)^(a>>>3),s1=r(b,17)^r(b,19)^(b>>>10);w[j]=(w[j-16]+s0+w[j-7]+s1)|0;}let [a,b,c,d,e,f,g,h]=H;for(let j=0;j<64;j++){const S1=r(e,6)^r(e,11)^r(e,25),ch=(e&f)^((~e)&g),t1=(h+S1+ch+K[j]+w[j])|0,S0=r(a,2)^r(a,13)^r(a,22),maj=(a&b)^(a&c)^(b&c),t2=(S0+maj)|0;h=g;g=f;f=e;e=(d+t1)|0;d=c;c=b;b=a;a=(t1+t2)|0;}H=[(H[0]+a)|0,(H[1]+b)|0,(H[2]+c)|0,(H[3]+d)|0,(H[4]+e)|0,(H[5]+f)|0,(H[6]+g)|0,(H[7]+h)|0];}
    return H.map(x=>(x>>>0).toString(16).padStart(8,'0')).join('');
  }
  async function digest(buffer){if(globalThis.crypto?.subtle){const out=await crypto.subtle.digest('SHA-256',buffer);return [...new Uint8Array(out)].map(x=>x.toString(16).padStart(2,'0')).join('');}return fallback(buffer);}
  window.cyberdeckSha256=digest;
})();
