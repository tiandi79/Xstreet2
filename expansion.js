// Reserved addresses outside the original 田. Never renumber an assigned plot.
// For each ring, visit N/E/S/W clockwise and leave at least 17 units at road corners.
// Supply the perimeter roads for each new ring before enabling occupancy.
export function outerPlot(index) {
  if(!Number.isSafeInteger(index)||index<0||index>1e7) throw RangeError('无效地块序号');
  let ring=0;
  while(index>=4*(10+4*ring)){
    index-=4*(10+4*ring);
    ring++;
  }
  const count=10+4*ring, side=Math.floor(index/count);
  const radius=139+44*ring;
  const offset=(index%count-(count-1)/2)*22;
  return {x:[offset,radius,-offset,-radius][side],
          z:[-radius,offset,radius,-offset][side],turn:[0,-1,2,1][side]};
}
