// PROTOTYPE - NOT FOR PRODUCTION
// Presentation-only gesture/focus state. Every actual action leaves via callbacks.
export class BattleInput {
  constructor({root, view, getState, action, merge, select, drag, back}) {
    Object.assign(this,{root,view,getState,action,merge,select,drag,back});
    this.gesture=null;this.blockClick=false;this.held=new Set();this.keyHeld=new Set();this.padNeedsRelease=false;this.listeners=[];this.disposed=false;
    this.on(root,'click',event=>this.click(event));
    this.on(root,'pointerdown',event=>this.pointerDown(event));
    this.on(root,'pointermove',event=>this.pointerMove(event));
    this.on(root,'pointerup',event=>this.pointerUp(event));
    this.on(root,'pointercancel',()=>this.reset());
    this.on(document,'keydown',event=>this.keyDown(event));
    this.on(document,'keyup',event=>{this.keyHeld.delete(event.code);if(event.code==='Space'||event.code==='Enter')event.preventDefault();});
    this.on(window,'blur',()=>this.reset());
    this.poll=()=>{if(this.disposed)return;this.gamepad();this.pollId=requestAnimationFrame(this.poll);};
    this.pollId=requestAnimationFrame(this.poll);
  }
  on(node,name,listener,options){node.addEventListener(name,listener,options);this.listeners.push(()=>node.removeEventListener(name,listener,options));}
  click(event){
    if(this.blockClick && event.detail>0){event.preventDefault();event.stopPropagation();return;}
    const node=event.target.closest('button[data-action]');if(!node||node.disabled||node.closest('[inert]'))return;
    event.preventDefault();
    if(node.dataset.action==='slot')this.select(Number(node.dataset.slot));
    else this.action(node.dataset.action,node);
  }
  pointerDown(event){
    if(event.button!==0 || !event.isPrimary)return;
    this.blockClick=false;
    const state=this.getState(),node=event.target.closest('.slot');
    if(state.busy||state.frame?.phase!=='battle'||this.view.dialogType||!node?.dataset.unitId)return;
    const unit=(state.frame.roster.units??[]).find(u=>u.id===node.dataset.unitId);if(!unit)return;
    this.gesture={id:event.pointerId,startX:event.clientX,startY:event.clientY,slot:unit.slot,unit,dragging:false};
    node.setPointerCapture(event.pointerId);
  }
  pointerMove(event){
    const g=this.gesture;if(!g||g.id!==event.pointerId)return;
    if(Math.hypot(event.clientX-g.startX,event.clientY-g.startY)>8)g.dragging=true;
    if(!g.dragging)return;
    event.preventDefault();
    const target=document.elementFromPoint(event.clientX,event.clientY)?.closest('.slot');
    this.drag(g.unit,event.clientX,event.clientY,target?Number(target.dataset.slot):-1);
  }
  pointerUp(event){
    const g=this.gesture;if(!g||g.id!==event.pointerId)return;
    this.gesture=null;
    if(g.dragging){
      event.preventDefault();event.stopPropagation();this.blockClick=true;
      const target=document.elementFromPoint(event.clientX,event.clientY)?.closest('.slot');
      this.drag(null);this.merge(g.unit,target?Number(target.dataset.slot):null);
    }
  }
  reset(){this.gesture=null;this.drag(null);this.padNeedsRelease=true;this.blockClick=true;}
  keyDown(event){
    if(event.altKey||event.ctrlKey||event.metaKey||event.isComposing)return;
    const code=event.code;
    if(['Enter','Space','Escape','Tab','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyS','KeyU'].includes(code)){
      if(event.repeat){event.preventDefault();return;}
      if(this.keyHeld.has(code)){event.preventDefault();return;}
      if(code!=='Tab')this.keyHeld.add(code);
      if(code==='Escape'){event.preventDefault();event.stopPropagation();this.back();return;}
      if(code==='Tab'&&this.view.dialogType){event.preventDefault();this.stepFocus(event.shiftKey?-1:1);return;}
      if(code==='Enter'||code==='Space'){
        const active=document.activeElement;
        if(active?.matches('button')){event.preventDefault();event.stopPropagation();if(!active.disabled)active.click();}
        return;
      }
      if(code.startsWith('Arrow')){event.preventDefault();this.navigate(code.slice(5).toLowerCase());return;}
      if(!this.view.dialogType && this.getState().frame?.phase==='battle'){
        if(code==='KeyS'){event.preventDefault();this.action('summon');}
        if(code==='KeyU'){event.preventDefault();this.action('statue');}
      }
    }
  }
  focusables(){
    const container=this.view.dialogType?this.view.dialog:this.view.stage;
    return [...container.querySelectorAll('button:not(:disabled),[href],input:not(:disabled),[tabindex="0"]')].filter(node=>!node.closest('[hidden]')&&node.getClientRects().length>0);
  }
  stepFocus(direction){
    const nodes=this.focusables();if(!nodes.length)return;
    const at=nodes.indexOf(document.activeElement);const index=at<0?(direction>0?0:nodes.length-1):(at+direction+nodes.length)%nodes.length;
    nodes[index].focus({preventScroll:true});nodes[index].scrollIntoView({block:'nearest',inline:'nearest'});
  }
  navigate(direction){
    const active=document.activeElement;
    if(!this.view.dialogType && active?.classList.contains('slot')){
      const slot=Number(active.dataset.slot),row=Math.floor(slot/7),col=slot%7;
      if((direction==='up'&&row===0)||(direction==='down'&&row===1)){
        // Leave the grid at its vertical edges; use enabled controls in DOM order.
        const nodes=this.focusables(),at=nodes.indexOf(active),isControl=node=>!node.classList.contains('slot');
        const outward=direction==='up'?nodes.slice(0,at).reverse():nodes.slice(at+1),controls=nodes.filter(isControl);
        const target=outward.find(isControl)??(direction==='up'?controls.at(-1):controls[0]);
        target?.focus({preventScroll:true});target?.scrollIntoView({block:'nearest',inline:'nearest'});return;
      }
      const target=direction==='left'?row*7+(col+6)%7:direction==='right'?row*7+(col+1)%7:((row+1)%2)*7+col;
      this.view.slots[target].focus({preventScroll:true});return;
    }
    this.stepFocus(direction==='up'||direction==='left'?-1:1);
  }
  gamepad(){
    if(document.hidden)return;
    const pads=navigator.getGamepads?.()??[];const pad=[...pads].find(p=>p?.connected&&p.mapping==='standard');
    if(!pad){this.held.clear();return;}
    const down=new Set();
    for(const [index,code] of [[0,'activate'],[1,'back'],[4,'scroll-up'],[5,'scroll-down'],[9,'pause'],[12,'up'],[13,'down'],[14,'left'],[15,'right']])if(pad.buttons[index]?.pressed)down.add(code);
    if(pad.axes[0]<-.6)down.add('left');else if(pad.axes[0]>.6)down.add('right');
    if(pad.axes[1]<-.6)down.add('up');else if(pad.axes[1]>.6)down.add('down');
    if(this.padNeedsRelease){this.held=down;if(down.size===0)this.padNeedsRelease=false;return;}
    for(const code of down){
      if(this.held.has(code))continue;
      if(['up','down','left','right'].includes(code))this.navigate(code);
      if(code==='activate'){const active=document.activeElement;if(active?.matches('button')&&!active.disabled)active.click();else this.stepFocus(1);}
      if(code==='back')this.back();
      if(code==='pause'){
        if(this.view.dialogType==='paused')this.action('resume');
        else if(!this.view.dialogType&&this.getState().frame?.phase==='battle')this.action('pause');
      }
      if(code.startsWith('scroll-')&&this.view.dialogType)this.view.dialog.scrollBy({top:code==='scroll-up'?-160:160,behavior:'instant'});
    }
    this.held=down;
  }
  dispose(){this.disposed=true;cancelAnimationFrame(this.pollId);this.listeners.forEach(off=>off());}
}
