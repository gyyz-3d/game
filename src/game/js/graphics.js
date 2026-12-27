let renderer;
const mix=(a,b,x)=>a+x*(b-a);
const sheet={},maps={},mesh={},tex={};
const mapBlob=(data,fmt)=>new Blob([data],{type:'image/'+fmt});
async function picture(id,fmt='webp',keep=false){
 let blob=mapBlob(bytes(id,keep),fmt);
 try{return await createImageBitmap(blob,{premultiplyAlpha:'none',colorSpaceConversion:'none'});}
 catch(_){let i=new Image();i.src=URL.createObjectURL(blob);try{await i.decode()}finally{URL.revokeObjectURL(i.src)}return i}
}
