// Geography from Natural Earth via world-atlas. No borders or targeting data.
import {readFileSync,writeFileSync} from 'node:fs'
const land=JSON.parse(readFileSync('.local/land-110m.json','utf8'))
const {scale,translate}=land.transform
const arcs=land.arcs.map(a=>{
 let x=0,y=0
 return a.map(([dx,dy])=>[(x+=dx)*scale[0]+translate[0],(y+=dy)*scale[1]+translate[1]])
})
function project([lon,lat]){return [Math.round((lon+177)*2.15),Math.round(184-lat*2.1)]}
function ringPath(ring){
  const pts=ring.flatMap(n=>n<0?arcs[~n].slice().reverse():arcs[n])
  if(pts.every(v=>v[1]<-58))return ''
  // Unwrap the Pacific seam before projecting individual rings.
  const unwrapped=[]
  for(const [raw,lat] of pts){
    let lon=raw
    const prev=unwrapped.at(-1)?.[0]??lon
    while(lon-prev>180)lon-=360
    while(lon-prev< -180)lon+=360
    unwrapped.push([lon,lat])
  }
  const offset=Math.min(...unwrapped.map(c=>c[0])) < -200?360:0
  return 'M'+unwrapped.map(([x,y])=>project([x+offset,y])).join(' ')+'Z'
}
const shapes=land.objects.land.geometries[0].arcs.map(poly=>poly.map(ringPath).join('')).join('')
const cities=[[-122,37],[-74,41],[-99,19],[-46,-23],[-0.1,51.5],[13,52],[3.4,6.5],[37,-1],[55,25],[77,13],[104,1],[114,22],[140,36],[151,-34]].map(project)
const links=[[0,1],[1,4],[2,3],[3,6],[4,6],[4,8],[5,12],[6,7],[7,9],[9,10],[10,11],[11,12],[10,13]]
const path=links.map(([a,b])=>{
 const [x,y]=cities[a],[u,v]=cities[b]
 return 'M'+x+','+y+' Q'+Math.round((x+u)*.5)+','+(Math.min(y,v)-Math.min(80,Math.round(18+Math.abs(u-x)*.28)))+' '+u+','+v
}).join(' ')
const dots=cities.map(([x,y],i)=>'<g transform="translate('+x+' '+y+')" fill="'+([1,6,10].includes(i)?'#c67335':'#186152')+'"><circle r="11" opacity=".15"/><circle r="5" stroke="#f6faf3" stroke-width="2"/></g>').join('')
writeFileSync('public/atlas.svg','<svg viewBox="0 0 770 320" xmlns="http://www.w3.org/2000/svg"><defs><pattern id="d" width="5" height="5" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.63" fill="#88ad9e"/></pattern></defs><path fill="url(#d)" fill-rule="evenodd" d="'+shapes+'"/><path d="'+path+'" fill="none" stroke="#276857" stroke-width="1.25" opacity=".72"/>'+dots+'</svg>')
