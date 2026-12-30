// PROTOTYPE - NOT FOR PRODUCTION
// D335. The renderer only previews a drop. S2 rechecks ownership and cooldown.
import {itemIcon} from './item-icons.mjs';
import {t} from './strings.mjs';

export class DailyHud {
  constructor(view) {
    this.view=view;
    this.world=view.root.querySelector('#world');
    this.host=view.root.querySelector('.daily-tray');
    this.drop=view.root.querySelector('.daily-drop');
    this.drag=null;
    this.host.addEventListener('pointerdown',event=>{
      const node=event.target.closest('button[data-item-id]');
      if(!node||node.disabled||!event.isPrimary||event.button!==0)return;
      this.drag={pointer:event.pointerId,id:node.dataset.itemId,x:event.clientX,y:event.clientY};
      node.setPointerCapture(event.pointerId);
    });
    this.host.addEventListener('pointermove',event=>{
      const g=this.drag;
      if(g?.pointer!==event.pointerId)return;
      if(Math.hypot(event.clientX-g.x,event.clientY-g.y)>9){
        g.moved=true;
        this.world.classList.toggle('daily-aim',this.inside(event));
        this.host.classList.add('is-dragging');
      }
    });
    this.host.addEventListener('pointerup',event=>{
      const g=this.drag;
      if(g?.pointer!==event.pointerId)return;
      const valid=g.moved&&this.inside(event);
      this.cancel();
      if(!g.moved)return;
      this.suppress=performance.now()+400;
      this.view.onDailyDrop?.(valid?g.id:null);
    });
    this.host.addEventListener('click',event=>{
      if(event.detail && performance.now()<this.suppress){event.preventDefault();event.stopPropagation()}
    },true);
    this.host.addEventListener('pointercancel',()=>{this.cancel();this.view.onDailyDrop?.(null)});
    window.addEventListener('blur',()=>this.cancel());
  }
  inside(event) {
    const rect=this.world.getBoundingClientRect();
    return event.clientX>=rect.left && event.clientX<=rect.right && event.clientY>=rect.top && event.clientY<=rect.bottom
      && !document.elementFromPoint(event.clientX,event.clientY)?.closest('.topbar,.expansion-button');
  }
  cancel(){
    this.drag=null;this.host.classList.remove('is-dragging');this.world.classList.remove('daily-aim');
  }
  update(state){
    const {frame:f,busy,aim}=state;
    const active=f?.daily?.active??[];
    const key=active.map(a=>a.id).join(',');
    if(this.key!==key){
      this.key=key;
      this.host.replaceChildren();
      for(const item of active){
        const node=document.createElement('button');
        node.type='button';node.className='daily-button';node.dataset.action='daily';
        node.dataset.itemId=item.id;node.dataset.key=item.id;
        node.innerHTML=itemIcon(item.id)+'<span></span>';
        this.host.append(node);
      }
    }
    const live=f?.phase==='battle';
    if(!live&&this.drag)this.cancel();
    this.host.hidden=!active.length;
    this.drop.hidden=!live||!aim;this.drop.disabled=busy;
    const target=active.find(a=>a.id===aim);
    if(target)this.drop.textContent=t('cast',{name:target.name})+' · '+t('aim');
    active.forEach((item,index)=>{
      const node=this.host.children[index];
      const status=!item.implemented?t('notActive'):item.activeRemaining>0?t('casting',{n:Math.ceil(item.activeRemaining)}):
        item.remaining>0?t('seconds',{n:Math.ceil(item.remaining)}):item.name;
      node.querySelector('span').textContent=status;
      node.setAttribute('aria-label',item.name+' '+(item.name===status?t('dailyReady'):status));
      node.title=item.name+' · '+item.description;
      node.setAttribute('aria-pressed',String(aim===item.id));
      node.classList.toggle('is-active',item.activeRemaining>0);
      node.disabled=busy||!live||item.remaining>0||!item.implemented;
    });
  }
}
