// Original vector-style app marks. Indexed PNG, no external assets or libraries.
function appIcon(size,gestion){
 const colors=gestion?[[233,79,0],[25,25,25],[255,255,255],[240,240,240]]:[[25,25,25],[233,79,0],[255,255,255],[240,240,240]];
 const stride=Math.ceil(size/4),raw=new Uint8Array((stride+1)*size);
 const inside=(x,y,a,b,c,d)=>x>=a&&x<c&&y>=b&&y<d;
 const round=(x,y,a,b,c,d,r)=>{if(!inside(x,y,a,b,c,d))return false;const xx=Math.max(a+r,Math.min(c-r,x)),yy=Math.max(b+r,Math.min(d-r,y));return (x-xx)**2+(y-yy)**2<=r*r};
 const poly=(x,y,pts)=>{let hit=false;for(let i=0,j=pts.length-1;i<pts.length;j=i++){const [a,b]=pts[i],[c,d]=pts[j];if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)hit=!hit}return hit};
 const digits={'9':['111','101','111','001','111'],'7':['111','001','010','010','010'],'4':['101','101','111','001','001']};
 function pixel(x,y){
  let k=0;
  if(gestion){
   if(round(x,y,19,19,81,81,12))k=1;
   if(inside(x,y,29,65,71,69))k=2;
   if(round(x,y,31,49,41,62,2)||round(x,y,45,38,55,62,2)||round(x,y,59,28,69,62,2))k=2;
  }else{
   if(y>=17&&y<=35&&((x-50)/14)**2+((y-35)/18)**2<=1&&((x-50)/8.5)**2+((y-35)/12)**2>=1)k=1;
   if(round(x,y,22,32,78,72,5))k=1;
   if(poly(x,y,[[32,62],[32,42],[39,42],[50,54],[61,42],[68,42],[68,62],[61,62],[61,52],[50,64],[39,52],[39,62]]))k=2;
   for(let i=0;i<3;i++){const dx=x-(34+i*12),dy=y-78;const ix=Math.floor(dx/3),iy=Math.floor(dy/2.5);if(dx>=0&&dy>=0&&ix<3&&iy<5&&digits['974'[i]][iy][ix]==='1')k=2}
  }
  return k;
 }
 for(let y=0;y<size;y++)for(let x=0;x<size;x++)raw[y*(stride+1)+1+(x>>2)]|=pixel((x+.5)*100/size,(y+.5)*100/size)<<(6-2*(x&3));
 const u32=n=>[(n>>>24)&255,(n>>>16)&255,(n>>>8)&255,n&255], enc=new TextEncoder();
 const chunk=(type,data)=>{const body=[...enc.encode(type),...data];let crc=0xffffffff;for(const byte of body){crc^=byte;for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}return [...u32(data.length),...body,...u32((crc^0xffffffff)>>>0)]};
 const z=[0x78,0x01];let a=1,b=0;for(let i=0;i<raw.length;i+=65535){const len=Math.min(65535,raw.length-i),last=i+len===raw.length;z.push(last?1:0,len&255,len>>8,(~len)&255,((~len)>>>8)&255);for(let j=i;j<i+len;j++){const v=raw[j];z.push(v);a=(a+v)%65521;b=(b+a)%65521}}z.push(...u32((b<<16)|a));
 return new Uint8Array([137,80,78,71,13,10,26,10,...chunk('IHDR',[...u32(size),...u32(size),2,3,0,0,0]),...chunk('PLTE',colors.flat()),...chunk('IDAT',z),...chunk('IEND',[])]);
}