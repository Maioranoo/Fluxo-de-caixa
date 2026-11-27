/** Mobile presentation history. No financial records or draft values are serialized. */
export type MobileRoute={tab:string;family:string;month:string;allowIncome?:boolean;type:"all"|"expense"|"income";menu:"more"|"launch"|null;importing:boolean;monthPicker:boolean;edit:{kind:"expense"|"income"|"member";id:number}|null;deletion:{kind:"expense"|"category";id:number}|null;report:{householdId:string;month:string;category:string;type:"expense"|"income";from?:string;to?:string;origin?:"relatorio"|"resumo"}|null};
export type HistoryPosition={top:number;focus:string};
type OwnedState={version:1;session:string;epoch:number;id:number;index:number};
type Entry={state:OwnedState;route:MobileRoute;views:Record<string,unknown>;position:HistoryPosition;rootDialog?:boolean};
export type NavigationGuard={dirty:boolean;busy:boolean;discard?:()=>void};
export type HistoryBrowser={readonly state:unknown;replace:(state:OwnedState)=>void;push:(state:OwnedState)=>void;go:(delta:number)=>void;listen:(listener:(state:unknown)=>void)=>()=>void;capture:()=>HistoryPosition;restore:(position:HistoryPosition,route:MobileRoute,views:Record<string,unknown>)=>void};
const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const zero=()=>({top:0,focus:""});

export class MobileHistoryStore {
  private browser:HistoryBrowser;
  private restoreRoute:(route:MobileRoute)=>void;
  private confirmLeave:()=>Promise<boolean>;
  private current:Entry|null=null;
  private entries=new Map<number,Entry>();
  private listeners=new Set<()=>void>();
  private guards=new Map<string,()=>NavigationGuard>();
  private dismissers=new Map<string,()=>void>();
  private session=Math.random().toString(36).slice(2);
  private epoch=0;private serial=0;private intent=false;private intentViews:Record<string,unknown>={};
  private cache:Record<string,unknown>={};private removeListener:(()=>void)|null=null;
  private restoring=false;private ready=true;private needsPosition=false;private checking=false;
  private bounce:(()=>void)|null=null;private allowedTarget:number|null=null;
  constructor(browser:HistoryBrowser,handlers:{restore:(route:MobileRoute)=>void;confirm:()=>Promise<boolean>}){this.browser=browser;this.restoreRoute=handlers.restore;this.confirmLeave=handlers.confirm;}
  get active(){return this.current!==null;}
  get route(){return this.current!.route;}
  subscribe=(listener:()=>void)=>{this.listeners.add(listener);return()=>{this.listeners.delete(listener);};};
  snapshot=()=>this.current?.views;
  private emit(){this.listeners.forEach(listener=>listener());}
  setHandlers(restore:(route:MobileRoute)=>void,confirm:()=>Promise<boolean>){this.restoreRoute=restore;this.confirmLeave=confirm;}
  setConfirm(confirm:()=>Promise<boolean>){this.confirmLeave=confirm;}
  start(route:MobileRoute){if(this.current)return;this.removeListener=this.browser.listen(state=>this.pop(state));this.reset(route);if(this.dismissers.size)this.rootDialogBoundary();}
  stop(){this.removeListener?.();this.removeListener=null;this.current=null;this.entries.clear();this.cache={};this.restoring=false;this.emit();}
  private reset(route:MobileRoute){this.epoch++;this.entries.clear();this.cache={};this.intent=false;this.intentViews={};this.restoring=false;this.current={state:{version:1,session:this.session,epoch:this.epoch,id:++this.serial,index:0},route,views:{},position:zero()};this.entries.set(this.serial,this.current);this.browser.replace(this.current.state);this.emit();}
  guard(key:string,read:()=>NavigationGuard){this.guards.set(key,read);return()=>{this.guards.delete(key);};}
  private rootDialogBoundary(){if(this.current?.state.index===0){this.capture();this.commit(this.current.route,this.current.views,true);this.current!.rootDialog=true;}}
  dismissOnBack(key:string,dismiss:()=>void){this.dismissers.set(key,dismiss);this.rootDialogBoundary();return()=>{this.dismissers.delete(key);if(!this.dismissers.size&&this.current?.rootDialog){const previous=this.previous();if(previous){this.allowedTarget=previous.state.id;this.browser.go(-1);}}};}
  preventUnload(){return this.active&&[...this.guards.values()].some(read=>{const guard=read();return guard.dirty||guard.busy;});}
  private async permitted(){
    const guards=[...this.guards.values()].map(read=>read());
    if(guards.some(guard=>guard.busy)||this.checking)return false;
    if(!guards.some(guard=>guard.dirty))return true;
    const epoch=this.epoch;
    this.checking=true;try{if(!await this.confirmLeave()||epoch!==this.epoch)return false;guards.filter(guard=>guard.dirty).forEach(guard=>guard.discard?.());return true;}finally{this.checking=false;}
  }
  async navigate(action:()=>void,views:Record<string,unknown>={}){
    if(!this.active){action();return;}
    if(!await this.permitted())return;
    this.capture();this.intent=true;this.intentViews=views;action();
  }
  capture(){if(this.current&&!this.restoring&&!this.intent&&this.ready)this.current.position=this.browser.capture();}
  observe(route:MobileRoute){
    if(!this.current)return;
    if(route.family!==this.current.route.family||route.allowIncome!==this.current.route.allowIncome){this.reset(route);return;}
    if(this.restoring){if(equal(route,this.current.route))this.restoring=false;return;}
    const old=this.current.route;
    if(equal(route,old)){if(this.intent){this.intent=false;for(const [key,value] of Object.entries(this.intentViews))this.replaceView(key,value);this.intentViews={};}return;}
    const previous=this.previous();
    const closed=Boolean((old.edit&&!route.edit)||(old.deletion&&!route.deletion)||(old.menu&&!route.menu&&old.tab===route.tab)||(old.importing&&!route.importing)||(old.monthPicker&&!route.monthPicker&&old.month===route.month));
    const submitted=(old.tab==="novo"||old.tab==="nova-entrada")&&route.tab==="gastos"&&!this.intent;
    if((closed||submitted)&&previous&&equal(previous.route,route)){this.intent=false;this.intentViews={};this.browser.go(-1);return;}
    const push=this.intent||Boolean(!old.edit&&route.edit)||Boolean(!old.deletion&&route.deletion)||Boolean(!old.menu&&route.menu)||Boolean(!old.importing&&route.importing)||Boolean(!old.monthPicker&&route.monthPicker)||old.month!==route.month;
    const views={...this.cache,...this.current.views,...this.intentViews};this.intent=false;this.intentViews={};
    // Selecting a month replaces its picker entry: Back returns to the old period.
    const switchingForm=(old.tab==="novo"||old.tab==="nova-entrada")&&(route.tab==="novo"||route.tab==="nova-entrada");
    this.commit(route,views,push&&!(old.monthPicker&&!route.monthPicker)&&!switchingForm);
  }
  private commit(route:MobileRoute,views:Record<string,unknown>,push:boolean){
    if(!this.current)return;
    if(push){for(const [id,entry] of this.entries)if(entry.state.index>this.current.state.index)this.entries.delete(id);const state={...this.current.state,id:++this.serial,index:this.current.state.index+1};this.current={state,route,views,position:zero()};this.entries.set(state.id,this.current);this.browser.push(state);this.needsPosition=true;}
    else{this.current={...this.current,route,views};this.entries.set(this.current.state.id,this.current);this.browser.replace(this.current.state);}
    this.cache={...views};this.emit();this.restorePosition();
  }
  readView<T=unknown>(key:string):T|undefined{return this.current?.views[key] as T|undefined;}
  replaceView(key:string,value:unknown){if(!this.current||equal(this.current.views[key],value))return;this.current={...this.current,views:{...this.current.views,[key]:value}};this.entries.set(this.current.state.id,this.current);this.cache={...this.cache,[key]:value};this.emit();}
  pushView(key:string,value:unknown){if(!this.current||equal(this.current.views[key],value)||[...this.guards.values()].some(read=>read().busy))return;this.capture();this.commit(this.current.route,{...this.current.views,[key]:value},true);}
  back(fallback:()=>void){if(this.previous())this.browser.go(-1);else void this.navigate(fallback);}
  backView(key:string,fallback:unknown){const previous=this.previous();if(previous&&equal(previous.route,this.current?.route))this.browser.go(-1);else this.replaceView(key,fallback);}
  closeView(key:string,value:unknown){const previous=this.previous();if(previous&&equal(previous.route,this.current?.route)){previous.views={...previous.views,[key]:value};this.cache={...this.cache,[key]:value};this.browser.go(-1);}else this.replaceView(key,value);}
  backTo(predicate:(route:MobileRoute)=>boolean,fallback:()=>void){if(!this.current){fallback();return;}const target=[...this.entries.values()].filter(entry=>entry.state.index<this.current!.state.index&&predicate(entry.route)).sort((a,b)=>b.state.index-a.state.index)[0];if(target)this.browser.go(target.state.index-this.current.state.index);else void this.navigate(fallback);}
  private previous(){if(!this.current)return undefined;return [...this.entries.values()].find(entry=>entry.state.index===this.current!.state.index-1);}
  setReady(ready:boolean,normalized?:MobileRoute){this.ready=ready;if(ready){if(this.restoring&&normalized&&this.current&&!equal(normalized,this.current.route))this.commit(normalized,this.current.views,false);this.restoring=false;this.restorePosition();}}
  private restorePosition(){if(this.current&&this.ready&&this.needsPosition){this.needsPosition=false;this.browser.restore(this.current.position,this.current.route,this.current.views);}}
  private pop(value:unknown){
    if(!this.current)return;
    const state=value as OwnedState|null;
    if(this.bounce&&state?.id===this.current.state.id&&state?.epoch===this.epoch){const resume=this.bounce;this.bounce=null;resume();return;}
    if(!state||state.version!==1)return;
    if(state.session!==this.session){this.browser.replace(this.current.state);return;}
    const target=this.entries.get(state.id);
    if(state.epoch!==this.epoch||!target||target.route.family!==this.current.route.family){this.browser.replace(this.current.state);return;}
    const delta=state.index-this.current.state.index;if(!delta)return;
    const dismiss=[...this.dismissers.values()].at(-1);
    if(target.rootDialog&&!dismiss){this.bounce=()=>{};this.browser.go(-delta);return;}
    if(this.current.rootDialog){
      this.allowedTarget=null;this.current=target;this.restoring=false;this.needsPosition=true;dismiss?.();this.emit();this.restorePosition();
      // A local close may display its discard confirmation instead of unmounting.
      queueMicrotask(()=>{if(this.current?.state.id===target.state.id&&this.dismissers.size)this.rootDialogBoundary();});
      return;
    }
    if(dismiss){this.bounce=dismiss;this.browser.go(-delta);return;}
    if(this.allowedTarget!==state.id&&[...this.guards.values()].some(read=>{const guard=read();return guard.dirty||guard.busy;})){
      this.bounce=()=>{void this.permitted().then(allowed=>{if(allowed){this.allowedTarget=state.id;this.browser.go(delta);}});};this.browser.go(-delta);return;
    }
    this.allowedTarget=null;this.intent=false;this.intentViews={};this.current=target;this.restoring=true;this.needsPosition=true;
    this.restoreRoute(target.route);this.emit();this.restorePosition();
  }
}
