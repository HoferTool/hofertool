const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./browser-CkzHRzYu.js","./browser-DkwGHqUD.js"])))=>i.map(i=>d[i]);
import{t as e}from"./preload-helper-BaNbYf_w.js";var t={x1c:{w:256,d:256,x0:2,y0:30,a:252,b:224},h2d:{w:350,d:320,x0:14.5,y0:2,a:321,b:316}},n=5,r=e=>`00000000-61cb-4c03-9d28-`+String(e).padStart(12,`0`),i=e=>Number(e.toFixed(4)),a=e=>String(e).replace(/&/g,`&amp;`).replace(/</g,`&lt;`).replace(/>/g,`&gt;`).replace(/"/g,`&quot;`),o=e=>[e.max[0]-e.min[0],e.max[1]-e.min[1]];function s(e,t){let r=e.map((e,t)=>({t:e,i:t,w:o(e.netz)[0],d:o(e.netz)[1]})).sort((e,t)=>t.d-e.d||t.w-e.w),i=[],a=null;for(let e of r){let r=()=>{a={reihen:[{y:0,h:e.d,x:0,teile:[]}]},i.push(a)};a||r();let o=a.reihen[a.reihen.length-1];if(o.teile.length&&o.x+e.w>t.a){let i=o.y+o.h+n;i+e.d>t.b?r():a.reihen.push({y:i,h:e.d,x:0,teile:[]}),o=a.reihen[a.reihen.length-1]}o.teile.push({...e,x:o.x,y:o.y}),o.x+=e.w+n}return i.map(e=>{let n=e.reihen.flatMap(e=>e.teile),r=Math.max(...n.map(e=>e.x+e.w)),i=Math.max(...n.map(e=>e.y+e.d)),a=r<=t.a?t.x0+(t.a-r)/2:(t.w-r)/2,o=i<=t.b?t.y0+(t.b-i)/2:(t.d-i)/2;return n.map(e=>({teil:e.t,cx:a+e.x+e.w/2,cy:o+e.y+e.d/2}))})}async function c({teile:n,drucker:o,titel:c}){let[{zipSync:l,strToU8:u},d]=await Promise.all([e(()=>import(`./browser-CkzHRzYu.js`),__vite__mapDeps([0,1]),import.meta.url),e(()=>import(`./bambu-profile-BrhuYGai.js`),[],import.meta.url)]),f=(d.default||d)[o]||(d.default||d).x1c,p=t[o]||t.x1c,m=s(n,p),h=Math.ceil(Math.sqrt(m.length)),g=[],_={},v=[],y=1;m.forEach((e,t)=>{let n=t%h*p.w*1.2,a=-Math.floor(t/h)*p.d*1.2,o=[];for(let{teil:t,cx:s,cy:c}of e){let e=t.netz,l=y++,u=y++,d=(e.min[0]+e.max[0])/2,f=(e.min[1]+e.max[1])/2,p=[],m=[];for(let t=0;t<e.pos.length;t+=3)p.push(`<vertex x="${i(e.pos[t]-d)}" y="${i(e.pos[t+1]-f)}" z="${i(e.pos[t+2]-e.min[2])}"/>`);for(let t=0;t<e.tri.length;t+=3)m.push(`<triangle v1="${e.tri[t]}" v2="${e.tri[t+1]}" v3="${e.tri[t+2]}"/>`);_[`3D/Objects/object_${l}.model`]=`<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06" requiredextensions="p">
 <metadata name="BambuStudio:3mfVersion">1</metadata>
 <resources>
  <object id="${l}" p:UUID="${r(l)}" type="model">
   <mesh><vertices>${p.join(``)}</vertices><triangles>${m.join(``)}</triangles></mesh>
  </object>
 </resources>
 <build/>
</model>`,g.push({oid:l,gid:u,name:t.name,tx:n+s,ty:a+c}),o.push(u)}v.push(`  <plate>
    <metadata key="plater_id" value="${t+1}"/>
    <metadata key="plater_name" value=""/>
    <metadata key="locked" value="false"/>
${o.map(e=>`    <model_instance>
      <metadata key="object_id" value="${e}"/>
      <metadata key="instance_id" value="0"/>
      <metadata key="identify_id" value="${e*10}"/>
    </model_instance>`).join(`
`)}
  </plate>`)});let b=`<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06" requiredextensions="p">
 <metadata name="Application">BambuStudio-02.04.00.70</metadata>
 <metadata name="BambuStudio:3mfVersion">1</metadata>
 <metadata name="Title">${a(c)}</metadata>
 <metadata name="Designer">HoferTool</metadata>
 <resources>
${g.map(e=>`  <object id="${e.gid}" p:UUID="${r(e.gid)}" type="model">
   <components><component p:path="/3D/Objects/object_${e.oid}.model" objectid="${e.oid}" p:UUID="${r(e.oid+5e4)}" transform="1 0 0 0 1 0 0 0 1 0 0 0"/></components>
  </object>`).join(`
`)}
 </resources>
 <build p:UUID="${r(99999)}">
${g.map(e=>`  <item objectid="${e.gid}" p:UUID="${r(e.gid+7e4)}" transform="1 0 0 0 1 0 0 0 1 ${i(e.tx)} ${i(e.ty)} 0" printable="1"/>`).join(`
`)}
 </build>
</model>`,x=`<?xml version="1.0" encoding="UTF-8"?>
<config>
${g.map(e=>`  <object id="${e.gid}">
    <metadata key="name" value="${a(e.name)}"/>
    <metadata key="extruder" value="1"/>
    <part id="${e.oid}" subtype="normal_part">
      <metadata key="name" value="${a(e.name)}"/>
      <metadata key="matrix" value="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/>
    </part>
  </object>`).join(`
`)}
${v.join(`
`)}
</config>`,S={"[Content_Types].xml":`<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
 <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
 <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
 <Default Extension="config" ContentType="text/xml"/>
</Types>`,"_rels/.rels":`<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
 <Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>
</Relationships>`,"3D/3dmodel.model":b,"3D/_rels/3dmodel.model.rels":`<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${g.map((e,t)=>` <Relationship Target="/3D/Objects/object_${e.oid}.model" Id="rel-${t+1}" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>`).join(`
`)}
</Relationships>`,..._,"Metadata/model_settings.config":x,"Metadata/project_settings.config":JSON.stringify(f,null,4)};return{daten:l(Object.fromEntries(Object.entries(S).map(([e,t])=>[e,u(t)]))),platten:m.length,teile:g.length}}function l(e,t=.5){let{pos:n,tri:r}=e,i=e.min[0],a=e.min[1],o=Math.ceil((e.max[0]-i)/t)+1,s=new Map;for(let e=0;e<r.length;e+=3){let c=r[e]*3,l=r[e+1]*3,u=r[e+2]*3,d=n[c],f=n[c+1],p=n[c+2],m=n[l],h=n[l+1],g=n[l+2],_=n[u],v=n[u+1],y=n[u+2],b=(m-d)*(v-f)-(h-f)*(_-d);if(Math.abs(b)<1e-12)continue;let x=b>0?-1:1,S=Math.max(0,Math.ceil((Math.min(d,m,_)-i)/t-.5)),C=Math.floor((Math.max(d,m,_)-i)/t-.5),w=Math.max(0,Math.ceil((Math.min(f,h,v)-a)/t-.5)),T=Math.floor((Math.max(f,h,v)-a)/t-.5);for(let e=w;e<=T;e++){let n=a+(e+.5)*t+13e-5;for(let r=S;r<=C;r++){let a=i+(r+.5)*t+17e-5,c=((m-a)*(v-n)-(h-n)*(_-a))/b,l=((_-a)*(f-n)-(v-n)*(d-a))/b,u=1-c-l;if(c<0||l<0||u<0)continue;let S=e*o+r,C=s.get(S);C||(C=[],s.set(S,C)),C.push(c*p+l*g+u*y,x)}}}let c=Math.ceil((e.max[1]-a)/t)+1,l=Math.ceil((e.max[2]-e.min[2])/t)+1,u=e.min[2],d=new Uint8Array(o*c*l),f=0;for(let[e,n]of s){let r=[];for(let e=0;e<n.length;e+=2)r.push([n[e],n[e+1]]);r.sort((e,t)=>e[0]-t[0]);let i=0,a=0;for(let[n,s]of r){if(i<=0&&i+s>0)a=n;else if(i>0&&i+s<=0)for(let r=Math.max(0,Math.ceil((a-u)/t-.5));r<l&&u+(r+.5)*t<n;r++)d[r*o*c+e]||(d[r*o*c+e]=1,f++);i+=s}}let p=o*c,m=0,h=(e,t,n)=>e<0||t<0||n<0||e>=o||t>=c||n>=l||!d[n*p+t*o+e];for(let e=0;e<l;e++)for(let t=0;t<c;t++)for(let n=0;n<o;n++){if(!d[e*p+t*o+n])continue;let r=!1;for(let i=1;i<=2&&!r;i++)r=h(n-i,t,e)||h(n+i,t,e)||h(n,t-i,e)||h(n,t+i,e)||h(n,t,e-i)||h(n,t,e+i);r&&m++}let g=t*t*t;return{innen:f*g,huelle:m*g}}var u={x1c:{schicht:.28,fluss:9,proSchicht:2.5,start:300},h2d:{schicht:.24,fluss:11,proSchicht:2.5,start:360}},d=1.32,f=.1;function p(e,n){let r=u[n]||u.x1c,i=t[n]||t.x1c,a=0,o=new Map;for(let t of e){if(!o.has(t.netz)){let e=l(t.netz);o.set(t.netz,e.huelle+f*(e.innen-e.huelle))}a+=o.get(t.netz)}let c=s(e,i),p=a/r.fluss;for(let e of c){let t=Math.max(...e.map(e=>e.teil.netz.max[2]-e.teil.netz.min[2]));p+=r.start+Math.ceil(t/r.schicht)*r.proSchicht}return{gramm:a/1e3*d,sekunden:p,platten:c.length,volumen:a}}function m(e){let t=e.gramm<10?Math.round(e.gramm*10)/10:Math.round(e.gramm),n=Math.max(1,Math.round(e.sekunden/60)),r=Math.floor(n/60),i=n%60;return`ca. ${String(t).replace(`.`,`,`)} g PLA, ca. ${r?r+` h `:``}${i} min`}export{c as bambuProjekt,p as schaetzung,m as schaetzungText};