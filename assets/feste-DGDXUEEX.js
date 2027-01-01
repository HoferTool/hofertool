function e(e){let t=e%19,n=Math.floor(e/100),r=e%100,i=Math.floor(n/4),a=n%4,o=Math.floor((n+8)/25),s=Math.floor((n-o+1)/3),c=(19*t+n-i-s+15)%30,l=Math.floor(r/4),u=r%4,d=(32+2*a+2*l-c-u)%7,f=Math.floor((t+11*c+22*d)/451),p=Math.floor((c+d-7*f+114)/31),m=(c+d-7*f+114)%31+1;return new Date(e,p-1,m)}function t(t){let n=new Date(t.getFullYear(),t.getMonth(),t.getDate());return Math.round((n-e(t.getFullYear()))/864e5)}function n(e,[t,n],[r,i]){let a=(e.getMonth()+1)*100+e.getDate(),o=t*100+n,s=r*100+i;return o<=s?a>=o&&a<=s:a>=o||a<=s}var r={samichlaus:{vorne:`<path d="M60 19 L86 17 C84 7 74 1 61 3 C54 4 49 8 46 13 C53 10 58 12 60 19 Z" fill="#d62828"/>
      <rect x="58" y="15" width="30" height="6" rx="3" fill="#f7f4ee" transform="rotate(-4 73 18)"/>
      <circle cx="45.5" cy="14" r="4.2" fill="#f7f4ee"/>`},partyhut:{vorne:`<path d="M63 18 L83 16 L71 -9 Z" fill="#f2c230"/>
      <path d="M66.5 11 L80 10 M69 4 L77.5 3.5" stroke="#1e3a8a" stroke-width="2.6"/>
      <circle cx="71" cy="-10" r="3.6" fill="#e63946"/>`},fasnacht:{vorne:`<path d="M64 17 L80 15.5 L73 -4 Z" fill="#2a9d8f"/>
      <path d="M67 10 L78 9.2" stroke="#f4a261" stroke-width="2.4"/>
      <circle cx="73" cy="-5" r="3" fill="#e76f51"/>
      <path d="M65 23 C70 19 81 19 85 23 C84 29 80 31 76 29 L75 27.5 L74 29 C70 31 66 29 65 23 Z" fill="#7b2cbf" stroke="#f2c230" stroke-width="1"/>
      <circle cx="75" cy="25.5" r="2.4" fill="#111"/><circle cx="75.8" cy="24.7" r=".8" fill="#fff"/>`},herz:{vorne:`<circle cx="70" cy="33" r="3" fill="#f4a3b5" opacity=".9"/>
      <path d="M102 38 C93 31 94 23 99.5 24 C101 24.3 102 26 102 27.5 C102 26 103 24.3 104.5 24 C110 23 111 31 102 38 Z" fill="#e63946"/>`},ostern:{vorne:`<ellipse cx="65" cy="3" rx="4.6" ry="13" transform="rotate(-16 65 3)" fill="#f4f1ea" stroke="#d9d3c5"/>
      <ellipse cx="65" cy="4" rx="2" ry="9" transform="rotate(-16 65 4)" fill="#f5b5c8"/>
      <ellipse cx="78" cy="2" rx="4.6" ry="13" transform="rotate(12 78 2)" fill="#f4f1ea" stroke="#d9d3c5"/>
      <ellipse cx="78" cy="3" rx="2" ry="9" transform="rotate(12 78 3)" fill="#f5b5c8"/>
      <ellipse cx="44" cy="92" rx="7" ry="9" fill="#8ecae6"/>
      <path d="M37.5 90 L40.5 87.5 L43.5 90 L46.5 87.5 L50 90" stroke="#ffb703" stroke-width="1.8" fill="none"/>
      <path d="M37.5 95 L40.5 92.5 L43.5 95 L46.5 92.5 L50 95" stroke="#fb8500" stroke-width="1.8" fill="none"/>`},augustfahne:{hinten:`<path d="M31 4 L34 54" stroke="#8a6a3a" stroke-width="2"/>
      <rect x="31" y="4" width="19" height="19" fill="#d52b1e"/>
      <rect x="38.7" y="7.5" width="3.6" height="12" fill="#fff"/>
      <rect x="34.5" y="11.7" width="12" height="3.6" fill="#fff"/>`},blume:{vorne:`<g fill="#f7a8c8"><circle cx="61" cy="12" r="3.4"/><circle cx="65.2" cy="15" r="3.4"/><circle cx="63.6" cy="20" r="3.4"/><circle cx="58.4" cy="20" r="3.4"/><circle cx="56.8" cy="15" r="3.4"/></g>
      <circle cx="61" cy="16.4" r="2.6" fill="#ffd166"/>`},sonnenbrille:{vorne:`<path d="M67 22 L85 21.5 L84 28 C81 31 77.5 30.5 76.5 27.5 L75.5 25 L74.5 27.5 C73 30.5 69.5 31 68 28.5 Z" fill="#111"/>
      <path d="M67 22.5 L57 24" stroke="#111" stroke-width="1.6"/>
      <path d="M78.5 23.5 L82 23.3" stroke="#6fd3ff" stroke-width="1.2" stroke-linecap="round"/>`},schal:{vorne:`<path d="M57 40 C63 47 74 47 81 40 L82 46 C75 53 63 53 56 46 Z" fill="#c8551b"/>
      <path d="M61 47 L56 64 L62.5 64 L66.5 49 Z" fill="#a8431a"/>
      <path d="M56.5 61 L63 61" stroke="#f2b233" stroke-width="1.4"/>`},wollmuetze:{vorne:`<path d="M59 20 C59 6 83 2 87 18 Z" fill="#2a6fdb"/>
      <rect x="57" y="15.5" width="31" height="6" rx="3" fill="#dfe8f7" transform="rotate(-4 72 18)"/>
      <circle cx="73" cy="5" r="4.6" fill="#f7f4ee"/>
      <path d="M57 40 C63 47 74 47 81 40 L82 46 C75 53 63 53 56 46 Z" fill="#2a6fdb"/>
      <path d="M61 47 L56 64 L62.5 64 L66.5 49 Z" fill="#1f56ae"/>`}};function i(e={}){return`<svg viewBox="0 0 124 100" xmlns="http://www.w3.org/2000/svg">
  ${e.hinten||``}
  <g fill="#f4f1ea">
    <path d="M22 50 L5 24 L15 33 L11 15 L23 32 L24 17 L31 38 Z"/>
    <ellipse cx="46" cy="54" rx="30" ry="21"/>
    <ellipse cx="67" cy="40" rx="11" ry="15"/>
    <circle cx="72" cy="28" r="12"/>
  </g>
  <g fill="#e2463b">
    <circle cx="67" cy="15" r="4.5"/><circle cx="73.5" cy="13.5" r="4.5"/><circle cx="79.5" cy="16.5" r="4"/>
    <ellipse cx="80" cy="40" rx="3.2" ry="5.5"/>
  </g>
  <path d="M82 25 L96 30 L82 35 Z" fill="#f2b233"/>
  <circle cx="75" cy="26" r="2.6" fill="#111"/>
  <g stroke="#f2b233" stroke-width="3" stroke-linecap="round" fill="none">
    <path class="huhn-bein" d="M40 72 L36 84 M36 84 L30 86 M36 84 L40 87"/>
    <path class="huhn-bein huhn-bein--2" d="M52 72 L50 84 M50 84 L44 86 M50 84 L54 87"/>
  </g>
  ${e.vorne||``}
  <g class="ib-huhn__fluegel"><path d="M30 50 C38 20 62 18 66 46 C56 60 40 62 30 50 Z" fill="#d9d3c5"/></g>
</svg>`}var a={feder:(e,t)=>({w:t*.4,h:t,html:``,stil:`border-radius:50% 50% 45% 45% / 70% 70% 30% 30%;background:linear-gradient(180deg,${e},rgba(0,0,0,.25))`}),schnee:(e,t)=>({w:t,h:t,html:`<svg viewBox="-10 -10 20 20"><g stroke="${e}" stroke-width="1.6" stroke-linecap="round"><path d="M0-9V9M-7.8-4.5L7.8 4.5M-7.8 4.5L7.8-4.5"/><path d="M-2.5-7L0-4.5L2.5-7M-2.5 7L0 4.5L2.5 7"/></g></svg>`}),ei:(e,t)=>({w:t*.75,h:t,html:`<svg viewBox="0 0 20 26"><ellipse cx="10" cy="14" rx="9" ry="11.5" fill="${e}"/><path d="M1.5 12 L5 9.5 L8.5 12 L12 9.5 L15.5 12 L18.5 10" stroke="#fff" stroke-width="1.8" fill="none" opacity=".85"/></svg>`}),konfetti:(e,t)=>({w:t*.45,h:t*.8,html:``,stil:`background:${e};border-radius:1px`}),blatt:(e,t)=>({w:t*.8,h:t,html:`<svg viewBox="0 0 20 24"><path d="M10 1 C18 6 19 16 10 23 C1 16 2 6 10 1 Z" fill="${e}"/><path d="M10 3 V23" stroke="rgba(0,0,0,.3)" stroke-width="1"/></svg>`}),bluete:(e,t)=>({w:t,h:t,html:`<svg viewBox="-10 -10 20 20"><g fill="${e}"><circle cx="0" cy="-5" r="4"/><circle cx="4.8" cy="-1.5" r="4"/><circle cx="3" cy="4" r="4"/><circle cx="-3" cy="4" r="4"/><circle cx="-4.8" cy="-1.5" r="4"/></g><circle r="2.4" fill="#ffd166"/></svg>`}),herz:(e,t)=>({w:t,h:t,html:`<svg viewBox="0 0 20 18"><path d="M10 17 C1 10 1 2 6 1.5 C8 1.3 9.5 3 10 4.5 C10.5 3 12 1.3 14 1.5 C19 2 19 10 10 17 Z" fill="${e}"/></svg>`}),funke:(e,t)=>({w:t*.6,h:t*.6,html:`<svg viewBox="-10 -10 20 20"><path d="M0-10L2.4-2.4L10 0L2.4 2.4L0 10L-2.4 2.4L-10 0L-2.4-2.4Z" fill="${e}"/></svg>`,stil:`filter:drop-shadow(0 0 4px ${e})`})};function o(e,t,n){return(a[e]||a.feder)(t,n)}var s=`drop-shadow(0 0 10px rgba(255,255,255,.14))`,c=(e,t,n,a,o={})=>({name:e,huhn:i(r[t]),faellt:n,farben:a,regen:null,leuchten:s,himmel:`#000`,...o});function l(e=new Date){let r=t(e);return n(e,[12,31],[1,2])?c(`silvester`,`partyhut`,`konfetti`,[`#f2c230`,`#e63946`,`#4cc9f0`,`#80ed99`,`#f72585`,`#ffffff`],{regen:`funke`,himmel:`radial-gradient(90% 35% at 50% -5%, rgba(242,194,48,.16), transparent 70%), #000`}):n(e,[12,1],[12,30])?c(`weihnachten`,`samichlaus`,`schnee`,[`#ffffff`,`#dfe8f7`,`#cfe3ff`],{regen:`schnee`,himmel:`radial-gradient(120% 40% at 50% 105%, rgba(214,40,40,.16), transparent 70%), radial-gradient(90% 30% at 50% -5%, rgba(120,170,255,.12), transparent 70%), #000`}):r>=-52&&r<=-46?c(`fasnacht`,`fasnacht`,`konfetti`,[`#e63946`,`#f2c230`,`#2a9d8f`,`#7b2cbf`,`#4cc9f0`,`#f4a261`],{regen:`konfetti`,himmel:`radial-gradient(120% 40% at 50% 105%, rgba(123,44,191,.18), transparent 70%), #000`}):n(e,[2,13],[2,14])?c(`valentinstag`,`herz`,`herz`,[`#e63946`,`#f4a3b5`,`#ff6b8b`],{regen:`herz`,himmel:`radial-gradient(120% 40% at 50% 105%, rgba(230,57,70,.18), transparent 70%), #000`}):r>=-7&&r<=1?c(`ostern`,`ostern`,`ei`,[`#8ecae6`,`#ffb703`,`#f5b5c8`,`#b5e48c`,`#cdb4db`,`#fb8500`],{regen:`bluete`,himmel:`radial-gradient(120% 40% at 50% 105%, rgba(181,228,140,.16), transparent 70%), #000`}):n(e,[7,28],[8,1])?c(`august`,`augustfahne`,`funke`,[`#d52b1e`,`#ffffff`,`#ffb703`],{regen:`funke`,himmel:`radial-gradient(120% 40% at 50% 105%, rgba(213,43,30,.2), transparent 70%), #000`}):n(e,[3,21],[6,20])?c(`fruehling`,`blume`,`bluete`,[`#f7a8c8`,`#ffffff`,`#ffc8dd`,`#cdb4db`],{regen:`bluete`,himmel:`radial-gradient(120% 40% at 50% 105%, rgba(247,168,200,.14), transparent 70%), #000`}):n(e,[6,21],[9,22])?c(`sommer`,`sonnenbrille`,`feder`,[`#f4f1ea`],{regen:`funke`,himmel:`radial-gradient(90% 35% at 50% -5%, rgba(255,183,3,.18), transparent 70%), #000`}):n(e,[9,23],[11,30])?c(`herbst`,`schal`,`blatt`,[`#c8551b`,`#e9a23b`,`#a8431a`,`#d4a017`,`#8c3b1a`],{regen:`blatt`,himmel:`radial-gradient(120% 40% at 50% 105%, rgba(200,85,27,.16), transparent 70%), #000`}):c(`winter`,`wollmuetze`,`schnee`,[`#ffffff`,`#dfe8f7`],{regen:`schnee`,himmel:`radial-gradient(90% 30% at 50% -5%, rgba(120,170,255,.12), transparent 70%), #000`})}export{i,l as n,o as r,r as t};