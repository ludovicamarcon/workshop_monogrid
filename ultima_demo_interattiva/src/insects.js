// Modelli 3D degli insetti, generati da codice.
// Portati da guida-installazione/index.html (three r128 -> pacchetto npm three).
import * as T from 'three'

export const hsl = (h, s, l) => `hsl(${((Math.round(h) % 360) + 360) % 360} ${s}% ${l}%)`
export const ANT = ['a filo', 'a clava', 'piumate', 'a spirale']
export const A = [
  { it: 'Farfalla', lat: 'Aglais io', d: { h: 8, w: 1, a: 3 } },
  { it: 'Coccinella', lat: 'Coccinella septempunctata', d: { h: 3, w: 0, a: 0 } },
  { it: 'Ape', lat: 'Apis mellifera', d: { h: 44, w: 1, a: 1 } },
  { it: 'Libellula', lat: 'Anax imperator', d: { h: 205, w: 1, a: 0 } },
]

const V=(x,y,z)=>new T.Vector3(x,y,z);
const col=(h,s,l)=>new T.Color().setHSL(((h%360)+360)%360/360,s/100,l/100);
function cv(w,h,fn,srgb=true){const c=document.createElement('canvas');c.width=w;c.height=h;fn(c.getContext('2d'),w,h);const t=new T.CanvasTexture(c);if(srgb)t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t}
const rngf=seed=>{let s=seed;return()=>(s=s*16807%2147483647)/2147483647};
let NOISE;const noise=()=>NOISE||(NOISE=(()=>{const t=cv(128,128,(g,w,h)=>{const d=g.createImageData(w,h);for(let i=0;i<d.data.length;i+=4){const v=Math.random()*255;d.data[i]=d.data[i+1]=d.data[i+2]=v;d.data[i+3]=255}g.putImageData(d,0,0)},false);t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(3,3);return t})());
const shell=(c,r=.2)=>new T.MeshPhysicalMaterial({color:c,roughness:r,metalness:0,clearcoat:1,clearcoatRoughness:.06});
const fur=c=>new T.MeshStandardMaterial({color:c,roughness:.95,metalness:0,bumpMap:noise(),bumpScale:.5});
const dark=(r=.25)=>new T.MeshPhysicalMaterial({color:0x0c0a09,roughness:r,clearcoat:.8,clearcoatRoughness:.12});
function ell(mat,rx,ry,rz,x=0,y=0,z=0){const m=new T.Mesh(new T.SphereGeometry(1,48,32),mat);m.scale.set(rx,ry,rz);m.position.set(x,y,z);m.castShadow=true;return m}
function tube(pts,r,mat){const m=new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts),28,r,8,false),mat);m.castShadow=true;return m}
function legs(g,mat,list,r){list.forEach(L=>[1,-1].forEach(s=>g.add(tube(L.map(p=>V(p[0]*s,p[1],p[2])),r,mat))))}

/* antenne in quattro stili */
function antenna(g,style,s,base,L,mat,r=.02){
 const P=[0,.22,.4,.6,.8,1].map(t=>V(base.x+s*(.1+.45*t)*L,base.y+(.28*Math.sin(t*2.2))*L,base.z+t*.9*L));
 const E=P[P.length-1].clone(),Tg=E.clone().sub(P[P.length-2]).normalize();
 if(style===3){for(let k=1;k<=18;k++){const a=k*.56,R=.15*L*(1-k/20);P.push(E.clone().add(V(s*R*Math.sin(a),R*(1-Math.cos(a)),0)))}}
 g.add(tube(P,r*L,mat));
 if(style===0){const m=ell(mat,.045*L,.045*L,.045*L,E.x,E.y,E.z);g.add(m)}
 if(style===1){const m=ell(mat,.08*L,.08*L,.22*L,E.x,E.y,E.z);m.quaternion.setFromUnitVectors(V(0,0,1),Tg);m.position.add(Tg.clone().multiplyScalar(.1*L));g.add(m)}
 if(style===2){const side=V(0,1,0);for(let k=0;k<14;k++){const t=.3+k*.05,i=Math.floor(t*5),f=t*5-i,p=P[Math.min(5,i)].clone().lerp(P[Math.min(5,i+1)],f),len=.34*L*(1.1-t*.55);
  [1,-1].forEach(sg=>{const d=V(s*.35,sg*.9,.2).normalize(),b=new T.Mesh(new T.CylinderGeometry(.007*L,.003*L,len,5),mat);b.quaternion.setFromUnitVectors(V(0,1,0),d);b.position.copy(p).add(d.clone().multiplyScalar(len/2));b.castShadow=true;g.add(b)})}}}

/* ali */
const sh=(st,cs)=>{const s=new T.Shape();s.moveTo(st[0],st[1]);cs.forEach(c=>s.bezierCurveTo(...c));return s};
const SH={
 bf:[sh([0,.2],[[.5,1.1,1.5,1.35,2,1],[2.4,.7,2,.1,1.5,-.2],[1,-.4,.4,-.2,0,-.1]]),sh([0,-.1],[[.6,-.1,1.4,-.3,1.6,-.9],[1.7,-1.5,1.1,-1.7,.6,-1.4],[.2,-1.1,.05,-.6,0,-.4]]),sh([0,.05],[[.4,.5,1,.4,1.15,0],[1,-.25,.4,-.2,0,-.05]])],
 bee:[sh([0,.05],[[.4,.6,1.3,.9,1.9,.55],[2.1,.3,1.9,-.1,1.4,-.15],[.9,-.2,.3,-.1,0,-.05]]),sh([0,0],[[.3,.3,.9,.4,1.2,.2],[1.35,.05,1.1,-.2,.7,-.2],[.3,-.2,.1,-.1,0,-.05]]),sh([0,0],[[.2,.2,.6,.25,.8,.1],[.9,0,.6,-.1,.3,-.1],[.1,-.08,0,-.04,0,0]])],
 dr:[sh([0,.1],[[.8,.35,2.2,.5,3.2,.3],[3.5,.2,3.4,-.05,3,-.12],[2,-.2,.8,-.15,0,-.1]]),sh([0,-.05],[[.7,.2,2,.35,3,.1],[3.4,-.05,3.2,-.35,2.7,-.38],[1.8,-.4,.7,-.35,0,-.25]]),sh([0,-.05],[[.7,.2,2,.35,3,.1],[3.4,-.05,3.2,-.35,2.7,-.38],[1.8,-.4,.7,-.35,0,-.25]])]
};
function wingMesh(shape,sc,mat,curl){
 const geo=new T.ShapeGeometry(shape,24);geo.scale(sc,sc,1);geo.computeBoundingBox();const bb=geo.boundingBox,pos=geo.attributes.position,uv=geo.attributes.uv;
 for(let i=0;i<pos.count;i++)uv.setXY(i,(pos.getX(i)-bb.min.x)/(bb.max.x-bb.min.x),(pos.getY(i)-bb.min.y)/(bb.max.y-bb.min.y));
 geo.rotateX(Math.PI/2);for(let i=0;i<pos.count;i++)pos.setY(i,pos.getY(i)+curl*pos.getX(i)*pos.getX(i));geo.computeVertexNormals();
 const m=new T.Mesh(geo,mat);m.castShadow=true;return m}
function addWings(g,cfg,n,mat){cfg.slice(0,n).forEach((c,i)=>[1,-1].forEach(s=>{const pv=new T.Group();pv.position.set(c.pos[0]*s,c.pos[1],c.pos[2]);pv.scale.x=s;pv.add(wingMesh(c.shape,c.sc,Array.isArray(mat)?mat[i]:mat,c.curl||.03));g.add(pv);g.userData.wings.push({pv,s,base:c.tilt,ph:i*.9})}))}
function butterflyTex(h){return cv(512,512,(g,w,H)=>{
 const hh=(h%360+360)%360,r=g.createRadialGradient(0,H/2,10,0,H/2,w*1.05);r.addColorStop(0,hsl(hh,55,11));r.addColorStop(.14,hsl(hh,72,24));r.addColorStop(.42,hsl(hh+8,88,45));r.addColorStop(.7,hsl(hh+14,92,56));r.addColorStop(1,hsl(hh+6,85,42));g.fillStyle=r;g.fillRect(0,0,w,H);
 const R=rngf(9);g.lineCap='round';
 /* nervature: tronchi che partono dal corpo, rastremati, con una o due biforcazioni */
 const vein=(x0,y0,cx,cy,x1,y1,a,b)=>{let px=x0,py=y0;for(let k=1;k<=14;k++){const t=k/14,u=1-t,x=u*u*x0+2*u*t*cx+t*t*x1,y=u*u*y0+2*u*t*cy+t*t*y1;g.lineWidth=a+(b-a)*t;g.beginPath();g.moveTo(px,py);g.lineTo(x,y);g.stroke();px=x;py=y}};
 const bez=(x0,y0,cx,cy,x1,y1,t)=>{const u=1-t;return[u*u*x0+2*u*t*cx+t*t*x1,u*u*y0+2*u*t*cy+t*t*y1]};
 g.strokeStyle=`hsla(${hh},60%,9%,.42)`;
 for(let i=0;i<7;i++){const ty=H*(.07+.86*i/6),cy=H/2+(ty-H/2)*.35,ex=w*(.95-.1*Math.pow((i-3)/3,2));vein(0,H/2,w*.45,cy,ex,ty,3.2,1.1);
  [.5,.72].forEach((t,j)=>{const[bx,by]=bez(0,H/2,w*.45,cy,ex,ty,t),d=(j?1:-1)*(i%2?1:-1);vein(bx,by,bx+w*.2,by+d*H*.05,ex*(.98),ty+d*H*.075,1.8-j*.4,.7)});
  if(i%2===0){const[bx,by]=bez(0,H/2,w*.45,cy,ex,ty,.38);vein(bx,by,bx+w*.2,by+(ty<H/2?-1:1)*H*.03,ex*.93,ty+(ty<H/2?1:-1)*H*.06,1.5,.6)}}
 /* nervature trasversali sottili vicino al margine */
 g.lineWidth=1;g.strokeStyle=`hsla(${hh},60%,9%,.2)`;for(let k=0;k<3;k++){const q=w*(.66+.07*k);g.beginPath();g.arc(0,H/2,q,-.62,.62);g.stroke()}
 /* striature di scaglie, delicate */
 g.lineWidth=1;for(let i=0;i<2600;i++){const x=R()*w,y=R()*H;g.strokeStyle=R()>.5?'rgba(255,235,210,.06)':'rgba(0,0,0,.07)';g.beginPath();g.moveTo(x,y);g.lineTo(x+R()*14,y+(R()-.5)*8);g.stroke()}
 /* bordo scuro morbido lungo il margine */
 const o=g.createRadialGradient(0,H/2,10,0,H/2,w*1.05);o.addColorStop(0,`hsla(${hh},50%,8%,0)`);o.addColorStop(.8,`hsla(${hh},50%,8%,0)`);o.addColorStop(.92,`hsla(${hh},50%,8%,.55)`);o.addColorStop(1,`hsla(${hh},45%,6%,.92)`);g.fillStyle=o;g.fillRect(0,0,w,H);
 const bd=g.createLinearGradient(0,0,0,H);bd.addColorStop(0,`hsla(${hh},50%,8%,.55)`);bd.addColorStop(.1,`hsla(${hh},50%,8%,0)`);bd.addColorStop(.9,`hsla(${hh},50%,8%,0)`);bd.addColorStop(1,`hsla(${hh},50%,8%,.55)`);g.fillStyle=bd;g.fillRect(0,0,w,H);
 /* gocce chiare dentro il bordo */
 for(let i=0;i<9;i++){const q=i/8-.5,a=q*1.9,x=w*(.9-.13*Math.pow(q*2,2)),y=H*(.5+Math.sin(a)*.46),s=4.5-Math.abs(q)*2;g.save();g.translate(x,y);g.rotate(a*.8);g.fillStyle=hsl(hh+10,55,88)+'';g.globalAlpha=.85;g.beginPath();g.moveTo(-s*2.4,0);g.bezierCurveTo(-s,-s*1.1,s*1.1,-s*1.1,s*1.1,0);g.bezierCurveTo(s*1.1,s*1.1,-s,s*1.1,-s*2.4,0);g.fill();g.restore()}})}
function membraneTex(h,s){return cv(512,256,(g,w,H)=>{
 g.fillStyle=`hsla(${h},${s}%,70%,.38)`;g.fillRect(0,0,w,H);g.strokeStyle='rgba(40,28,18,.9)';g.lineWidth=3;
 for(let i=0;i<7;i++){g.beginPath();g.moveTo(0,H*.5);g.quadraticCurveTo(w*.5,H*(.5+(i/6-.5)*.5),w,H*(.12+.76*i/6));g.stroke()}
 const R=rngf(7);g.lineWidth=1.6;g.strokeStyle='rgba(40,28,18,.7)';for(let i=0;i<70;i++){const x=w*.1+R()*w*.88,y=H*.1+R()*H*.8;g.beginPath();g.moveTo(x,y);g.lineTo(x+(R()-.5)*10,y+(R()-.5)*34);g.stroke()}
 g.fillStyle='rgba(60,40,20,.95)';g.fillRect(w*.84,H*.08,w*.05,H*.07)})}
const memMat=t=>new T.MeshPhysicalMaterial({map:t,transparent:true,roughness:.12,metalness:0,clearcoat:.6,side:T.DoubleSide,depthWrite:false});

/* insetti: asse del corpo lungo Z, testa verso +Z */
function mkButterfly(p){const g=new T.Group();g.userData.wings=[];
 const body=fur(0x20150e),blk=dark(.2);
 g.add(ell(body,.17,.17,.95,0,0,-1.15),ell(body,.28,.27,.55,0,0,-.05),ell(body,.2,.2,.21,0,0,.62));
 [1,-1].forEach(s=>g.add(ell(blk,.1,.12,.1,.13*s,.05,.7)));
 legs(g,dark(.5),[[[.1,-.15,.3],[.4,-.4,.45],[.6,-.8,.5]],[[.12,-.15,.1],[.45,-.45,.1],[.7,-.9,.05]],[[.1,-.12,-.1],[.4,-.4,-.3],[.55,-.85,-.5]]],.022);
 [1,-1].forEach(s=>antenna(g,p.a,s,V(.07*s,.16,.7),1.5,dark(.4),.016));
 const tx=butterflyTex(p.h),m=new T.MeshPhysicalMaterial({map:tx,roughness:.45,metalness:.05,sheen:.3,sheenColor:new T.Color().setHSL(((p.h+40)%360)/360,.85,.65),clearcoat:.25,clearcoatRoughness:.2,side:T.DoubleSide});
 addWings(g,[{shape:SH.bf[0],sc:1,pos:[.15,.1,.2],tilt:.2},{shape:SH.bf[1],sc:1,pos:[.15,.08,-.1],tilt:.14},{shape:SH.bf[2],sc:.9,pos:[.15,.15,.3],tilt:.3}],p.w+1,m);return g}
function mkLadybug(p){const g=new T.Group();g.userData.wings=[];
 const red=shell(col(p.h,90,36),.14),blk=dark(.18),rx=1,ry=.82,rz=1.28,cy=.1,cz=-.1;
 const dome=new T.Mesh(new T.SphereGeometry(1,64,40,0,Math.PI*2,0,Math.PI/2),red);dome.scale.set(rx,ry,rz);dome.position.set(0,cy,cz);dome.castShadow=true;g.add(dome);
 g.add(ell(blk,.92,.2,1.15,0,.08,cz));
 const surf=(x,z)=>{const q=1-(x/rx)**2-((z-cz)/rz)**2;return q>0?cy+ry*Math.sqrt(q):null};
 const nrm=(x,y,z)=>V(x/rx**2,(y-cy)/ry**2,(z-cz)/rz**2).normalize();
 [[.45,.25,.17],[.56,-.4,.15],[.3,-.85,.12],[0,.7,.1],[-.45,.25,.17],[-.56,-.4,.15],[-.3,-.85,.12]].forEach(([x,z,r])=>{const y=surf(x,z);if(y==null)return;const n=nrm(x,y,z),m=ell(blk,r,r*.16,r,x,y,z);m.position.add(n.clone().multiplyScalar(.004));m.quaternion.setFromUnitVectors(V(0,1,0),n);g.add(m)});
 const sp=[];for(let k=0;k<=24;k++){const z=1.17-k*(2.2/24),y=surf(0,z);if(y!=null)sp.push(V(0,y+.012,z))}g.add(tube(sp,.016,blk));
 g.add(ell(blk,.62,.33,.42,0,.12,1.22));
 [1,-1].forEach(s=>g.add(ell(new T.MeshPhysicalMaterial({color:0xf3efe2,roughness:.3,clearcoat:.6}),.16,.035,.14,.42*s,.34,1.28)));
 g.add(ell(blk,.3,.2,.2,0,.0,1.6));
 [1,-1].forEach(s=>g.add(ell(new T.MeshPhysicalMaterial({color:0x050505,roughness:.05,clearcoat:1}),.06,.07,.06,.17*s,.07,1.7)));
 legs(g,blk,[[[.55,-.02,.8],[1,-.1,1.05],[1.25,-.55,1.2]],[[.7,-.02,.1],[1.2,-.1,.2],[1.5,-.6,.3]],[[.55,-.02,-.6],[1,-.1,-.85],[1.15,-.65,-1.1]]],.045);
 [1,-1].forEach(s=>antenna(g,p.a,s,V(.1*s,.08,1.72),.9,blk,.022));
 const mm=memMat(membraneTex(35,30));
 addWings(g,[{shape:SH.bee[0],sc:1.15,pos:[.35,.28,.55],tilt:.3},{shape:SH.bee[1],sc:1.15,pos:[.35,.26,.15],tilt:.25},{shape:SH.bee[2],sc:1.15,pos:[.35,.24,-.25],tilt:.2}],p.w+1,mm);return g}
function mkBee(p){const g=new T.Group();g.userData.wings=[];
 const y0=-2.1,y1=-.1,pts=[];for(let k=0;k<=30;k++){const t=k/30,r=.7*Math.sqrt(Math.max(0,1-((t-.6)/.6)**2));pts.push(new T.Vector2(Math.max(r,.001),y0+(y1-y0)*t))}pts.push(new T.Vector2(.001,y1));
 const st=cv(8,256,(c,w,h)=>{const gold=hsl(p.h,95,52),bk='#17100a',B=[[0,.1,bk],[.1,.3,gold],[.3,.43,bk],[.43,.62,gold],[.62,.76,bk],[.76,.9,gold],[.9,1,bk]];B.forEach(([a,b,cc])=>{c.fillStyle=cc;c.fillRect(0,h*(1-b),w,h*(b-a)+1)})}),
  ab=new T.Mesh(new T.LatheGeometry(pts,56),new T.MeshStandardMaterial({map:st,roughness:.42}));ab.rotation.x=Math.PI/2;ab.castShadow=true;g.add(ab);
 g.add(ell(fur(col(p.h,80,27)),.6,.56,.62,0,.1,.45));
 g.add(ell(fur(0x2a1c10),.34,.34,.3,0,.05,1.15));
 [1,-1].forEach(s=>g.add(ell(new T.MeshPhysicalMaterial({color:0x14100c,roughness:.08,clearcoat:1}),.17,.24,.2,.27*s,.12,1.12)));
 const bd=dark(.5);legs(g,bd,[[[.3,-.3,.8],[.7,-.5,.9],[.85,-1,.95]],[[.4,-.35,.4],[.85,-.55,.4],[1.05,-1.05,.35]],[[.35,-.3,0],[.8,-.55,-.2],[.95,-1.1,-.4]]],.045);
 [1,-1].forEach(s=>antenna(g,p.a,s,V(.12*s,.3,1.38),.9,bd,.026));
 const sti=new T.Mesh(new T.ConeGeometry(.06,.3,8),dark(.3));sti.rotation.x=-Math.PI/2;sti.position.set(0,0,-2.25);g.add(sti);
 const mm=memMat(membraneTex(45,40));
 addWings(g,[{shape:SH.bee[0],sc:1.1,pos:[.3,.6,.4],tilt:.32},{shape:SH.bee[1],sc:1.1,pos:[.3,.56,.15],tilt:.26},{shape:SH.bee[2],sc:1.1,pos:[.3,.52,-.1],tilt:.2}],p.w+1,mm);return g}
function mkDragonfly(p){const g=new T.Group();g.userData.wings=[];
 const pts=[];for(let k=0;k<=110;k++){const t=k/110;pts.push(new T.Vector2(.085*(1+.14*Math.cos(t*Math.PI*2*11))*(1-.35*t)*(t<.04?t/.04+.2:1),-3.5+3*t))}pts.push(new T.Vector2(.001,-.5));
 const bodyM=shell(col(p.h,85,36),.22);bodyM.metalness=.15;
 const ab=new T.Mesh(new T.LatheGeometry(pts,24),bodyM);ab.rotation.x=Math.PI/2;ab.castShadow=true;g.add(ab);
 g.add(ell(shell(col(p.h,75,30),.25),.36,.38,.7,0,.1,.1),ell(bodyM,.3,.26,.24,0,.1,.88));
 const eye=new T.MeshPhysicalMaterial({color:col(p.h,85,34),roughness:.08,metalness:.2,clearcoat:1});
 [1,-1].forEach(s=>g.add(ell(eye,.3,.3,.3,.23*s,.2,.92)));
 const bk=dark(.4);legs(g,bk,[[[.12,-.2,.55],[.3,-.5,.8],[.35,-.62,1.0]],[[.14,-.25,.3],[.34,-.55,.5],[.4,-.7,.7]],[[.14,-.25,.05],[.36,-.55,.15],[.42,-.72,.3]]],.03);
 [1,-1].forEach(s=>antenna(g,p.a,s,V(.09*s,.3,1.08),.55,bk,.02));
 const mm=memMat(membraneTex(190,25));
 addWings(g,[{shape:SH.dr[0],sc:1,pos:[.2,.4,.5],tilt:.05,curl:.01},{shape:SH.dr[1],sc:1,pos:[.2,.38,.1],tilt:.05,curl:.01},{shape:SH.dr[2],sc:.62,pos:[.2,.36,-.3],tilt:.08,curl:.01}],p.w+1,mm);return g}
export const MK=[mkButterfly,mkLadybug,mkBee,mkDragonfly];

export function disposeObject(o) { o.traverse(n => { if (n.geometry) n.geometry.dispose(); if (n.material) (Array.isArray(n.material) ? n.material : [n.material]).forEach(m => { if (m.map && m.map !== NOISE) m.map.dispose(); m.dispose() }) }) }
