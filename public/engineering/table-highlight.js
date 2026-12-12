// Visual-only crosshair; never changes project data or captures editing controls.
(() => {
  let pointerCell=null,focusCell=null,table=null,layout=null,frame=0;
  let painted=[];
  const cellFor=target=>{
    const cell=target?.closest?.('td,th');
    return cell?.closest('table')?.id==='table'?cell:null;
  };
  function clear(){
    for(const cell of painted)cell.classList.remove('grid-hover-row','grid-hover-column','grid-hover-cell');
    painted=[];
  }
  function buildLayout(grid){
    const rows=Array.from(grid.rows),occupied=[],ranges=new Map();
    rows.forEach((row,rowIndex)=>{
      occupied[rowIndex]??=[];
      let column=0;
      for(const cell of row.cells){
        while(occupied[rowIndex][column])column++;
        const width=cell.colSpan||1;
        const height=cell.rowSpan===0?rows.length-rowIndex:cell.rowSpan;
        ranges.set(cell,{start:column,end:column+width});
        for(let r=rowIndex;r<Math.min(rows.length,rowIndex+height);r++){
          occupied[r]??=[];
          for(let c=column;c<column+width;c++)occupied[r][c]=true;
        }
        column+=width;
      }
    });
    return ranges;
  }
  const observer=new MutationObserver(()=>{
    layout=null;clear();
    table?.querySelectorAll('.grid-hover-row,.grid-hover-column,.grid-hover-cell').forEach(cell=>cell.classList.remove('grid-hover-row','grid-hover-column','grid-hover-cell'));
    if(!pointerCell?.isConnected)pointerCell=null;
    if(!focusCell?.isConnected)focusCell=null;
    schedule();
  });
  function render(){
    frame=0;clear();
    const active=pointerCell?.isConnected?pointerCell:focusCell?.isConnected?focusCell:null;
    if(!active)return;
    const grid=active.closest('table');
    if(grid!==table){
      observer.disconnect();table=grid;layout=null;
      observer.observe(grid,{childList:true,subtree:true,attributes:true,attributeFilter:['colspan','rowspan']});
    }
    layout??=buildLayout(grid);
    const target=layout.get(active);
    if(!target)return;
    for(const [cell,range] of layout){
      const inRow=cell.parentElement===active.parentElement;
      const inColumn=range.start<target.end&&range.end>target.start;
      if(inRow||inColumn){
        cell.classList.toggle('grid-hover-row',inRow);
        cell.classList.toggle('grid-hover-column',inColumn);
        painted.push(cell);
      }
    }
    active.classList.add('grid-hover-cell');
  }
  function schedule(){if(!frame)frame=requestAnimationFrame(render);}
  document.addEventListener('pointerover',event=>{
    if(event.pointerType==='touch')return;
    const cell=cellFor(event.target);
    if(cell===pointerCell)return;
    pointerCell=cell;schedule();
  });
  document.addEventListener('pointerout',event=>{
    if(pointerCell&&!table?.contains(event.relatedTarget)&&!cellFor(event.relatedTarget)){
      pointerCell=null;schedule();
    }
  });
  document.addEventListener('focusin',event=>{focusCell=cellFor(event.target);schedule();});
  document.addEventListener('focusout',event=>{focusCell=cellFor(event.relatedTarget);schedule();});
  window.addEventListener('blur',()=>{pointerCell=null;focusCell=null;clear();});
})();
