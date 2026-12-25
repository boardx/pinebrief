const glyphs={
compass:'<circle cx="12" cy="12" r="9"/><path d="m16 8-2.5 5.5L8 16l2.5-5.5Z"/>',
radar:'<path d="M19 6a9 9 0 1 1-6-3M16 10a5 5 0 1 1-6-3M12 12l8-9"/><circle cx="12" cy="12" r="1"/>',
bookmark:'<path d="M6 4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21l-6-4-6 4Z"/>',
user:'<circle cx="12" cy="8" r="3.7"/><path d="M5 20v-1a7 5 0 0 1 14 0v1Z"/>',
down:'<path d="m6 9 6 6 6-6"/>',plus:'<path d="M12 4v16M4 12h16"/>',
search:'<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>',
tune:'<path d="M3 7h5m4 0h9M3 17h9m4 0h5"/><circle cx="10" cy="7" r="2"/><circle cx="14" cy="17" r="2"/>',
sort:'<path d="M4 6h12M4 11h8M4 16h4m10-5v10m-3-3 3 3 3-3"/>',
close:'<path d="M6 6l12 12M6 18 18 6"/>',out:'<path d="M7 17 18 6M7 6h11v11"/>',
building:'<path d="M3 20h18M4 17h16M6 10v5m4-5v5m4-5v5m4-5v5M12 3 2 8h20Z"/>',
tree:'<path d="m12 2 5 7h-2l4 5h-3l4 5H4l4-5H5l4-5H7zM12 19v3"/>',
scale:'<path d="M12 3v17m-5 0h10M4 7l8-2 8 2m-15 0-3 7h6zm14 0-3 7h6M2 14q3 4 6 0m8 0q3 4 6 0"/>',
health:'<path d="M20 5c-2-2-6-2-8 1C9 2 3 3 2 8q-1 5 10 13 11-8 10-13l-2-3ZM6 12h3l2-3 2 6 2-3h3"/>',
atom:'<ellipse cx="12" cy="12" rx="4" ry="11" transform="rotate(-45 12 12)"/><ellipse cx="12" cy="12" rx="4" ry="11" transform="rotate(45 12 12)"/><circle cx="12" cy="12" r="1"/>',
book:'<path d="M12 7Q7 4 3 5v13q4-1 9 2 5-3 9-2V5q-4-1-9 2Zm0 0v13"/>',
globe:'<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
rss:'<circle cx="5" cy="19" r="1"/><path d="M4 10a10 10 0 0 1 10 10M4 4a16 16 0 0 1 16 16"/>'
}
export const icon=n=>'<svg class="icon" aria-hidden="true" viewBox="0 0 24 24">'+glyphs[n]+'</svg>'
export function emblem(g){
  const str=g.code+' '+g.agency
  const [name,color]=/DOJ|Justice/.test(str)?['scale','iris']:/USDA|Forest|DOI|EPA|NOAA|Fish/.test(str)?['tree','']:/NIH|HHS|Health|CDC/.test(str)?['health','red']:/PAMS|Science|NSF|NASA|Energy|DOD/.test(str)?['atom','sky']:/Education|Library|Arts|NEH/.test(str)?['book','amber']:/DOS|State|USAID/.test(str)?['globe','aqua']:['building','amber']
  return '<span class="emblem '+color+'">'+icon(name)+'</span>'
}
