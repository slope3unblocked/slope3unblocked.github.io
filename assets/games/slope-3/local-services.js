/* Local replacements for the host's optional SDK and Firebase integrations.
   No provider API, advertising or analytics requests are made by this adapter. */
'use strict';
window.config={
  gameId:'slope-3',eventLog:false,buildAPI:'',enableMoreGame:'no',enablePromotion:false,
  enableAds:false,pubId:'',pub_id:'',sdkType:'',gdHost:false,sdkversion:5,hostindex:1,
  companyName:'azgames.io',productName:'Slope 3',productVersion:'25020303',
  allow_play:'yes',allow_host:'yes',allow_embed:'yes',
  unlockTimer:0,timeShowInter:0,timeShowReward:0,domainHost:location.hostname,
  game:null,promotion:null,debug:false,adsDebug:false,enablePreroll:false,sourceHtml:"RHhrUUVRZGJid2xHVUFnV0IwY01HeE1FQ2doS0NCdE9MRTlESGdJZUJ3WUxGUWNCRERJU1ZGb0xNdz09"
};
window.GMSOFT_OPTIONS=window.config;
window.GMDEBUG={};
window.GMPERFORM={LOAD:Date.now()};
window.gmEvent=()=>{};
window.loadGMData=()=>{};
window.gmdebug=()=>{};
window.gmdebugtime=()=>{};
window.firebaseSetUserProperties=()=>{};
window.firebaseLogEvent=()=>{};
window.firebaseLogEventParameter=()=>{};

(()=>{
  const prefix='slope3-local-game-';
  let memory={};
  const read=(key,fallback)=>{
    try{return JSON.parse(localStorage.getItem(prefix+key))??fallback;}
    catch{return memory[key]??fallback;}
  };
  const write=(key,value)=>{
    memory[key]=value;
    try{localStorage.setItem(prefix+key,JSON.stringify(value));}catch{}
  };
  const newId=()=>window.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
  const uid=read('uid',null)||newId();
  write('uid',uid);
  const user={uid,isAnonymous:true,displayName:null,email:null,photoURL:null,
    getIdToken:()=>Promise.resolve('local'),delete:()=>Promise.resolve(),
    toJSON(){return {uid:this.uid,isAnonymous:true,displayName:null,email:null,photoURL:null};}};
  let signedIn=user;
  const listeners=new Set();
  const notify=()=>{for(const listener of listeners)queueMicrotask(()=>listener(signedIn));};
  const accountUnavailable=()=>Promise.reject({code:'auth/offline',message:'Account sign-in requires the original online service.'});
  const auth={
    get currentUser(){return signedIn;},
    onAuthStateChanged(fn){listeners.add(fn);queueMicrotask(()=>fn(signedIn));return()=>listeners.delete(fn);},
    signInAnonymously(){signedIn=user;notify();return Promise.resolve({user});},
    signOut(){signedIn=null;notify();return Promise.resolve();},
    signInWithEmailAndPassword:accountUnavailable,
    createUserWithEmailAndPassword:accountUnavailable,
    sendPasswordResetEmail:accountUnavailable,
    signInWithPopup:accountUnavailable
  };
  const clone=value=>JSON.parse(JSON.stringify(value));
  const reference=(name,id)=>({
    id,
    get(){return Promise.resolve(snapshot(name,id));},
    set(value,options){
      const rows=read('records-'+name,{});
      rows[id]=options?.merge?{...(rows[id]||{}),...clone(value)}:clone(value);
      write('records-'+name,rows);return Promise.resolve();
    },
    update(value){
      const rows=read('records-'+name,{});
      const row=rows[id]||{};
      for(const [key,item] of Object.entries(value)){
        if(item?.__operation==='union')row[key]=[...new Set([...(row[key]||[]),...item.values])];
        else if(item?.__operation==='remove')row[key]=(row[key]||[]).filter(x=>!item.values.includes(x));
        else if(item?.__operation==='increment')row[key]=(Number(row[key])||0)+item.value;
        else row[key]=clone(item);
      }
      rows[id]=row;write('records-'+name,rows);return Promise.resolve();
    },
    delete(){const rows=read('records-'+name,{});delete rows[id];write('records-'+name,rows);return Promise.resolve();}
  });
  const snapshot=(name,id)=>{
    const data=read('records-'+name,{})[id];
    return {id,exists:data!==undefined,ref:reference(name,id),data:()=>data===undefined?undefined:clone(data),get:key=>data?.[key]};
  };
  const collection=(name,filters=[],orders=[],maximum=Infinity)=>({
    id:name,
    doc:id=>reference(name,String(id||newId())),
    add(value){const doc=reference(name,newId());return doc.set(value).then(()=>doc);},
    where(field,operator,value){return collection(name,[...filters,{field,operator,value}],orders,maximum);},
    orderBy(field,direction='asc'){return collection(name,filters,[...orders,{field,direction}],maximum);},
    limit(value){return collection(name,filters,orders,Math.max(0,Number(value)||0));},
    get(){
      let rows=Object.entries(read('records-'+name,{}));
      rows=rows.filter(([,row])=>filters.every(({field,operator,value})=>{
        const actual=row[field];
        switch(operator){
          case '==':return actual===value;
          case '!=':return actual!==value;
          case '<':return actual<value;
          case '<=':return actual<=value;
          case '>':return actual>value;
          case '>=':return actual>=value;
          case 'in':return value.includes(actual);
          case 'array-contains':return actual?.includes(value);
          default:return false;
        }
      }));
      rows.sort((a,b)=>{
        for(const {field,direction} of orders){
          const left=a[1][field],right=b[1][field];
          const order=left===right?0:left<right?-1:1;
          if(order)return direction==='desc'?-order:order;
        }
        return 0;
      });
      const docs=rows.slice(0,maximum).map(([id])=>snapshot(name,id));
      return Promise.resolve({docs,empty:!docs.length,size:docs.length,forEach:fn=>docs.forEach(fn)});
    }
  });
  const firestore=()=>({collection:name=>collection(String(name)),settings(){},enablePersistence:()=>Promise.resolve()});
  firestore.FieldValue={
    serverTimestamp:()=>Date.now(),
    arrayUnion:(...values)=>({__operation:'union',values}),
    arrayRemove:(...values)=>({__operation:'remove',values}),
    increment:value=>({__operation:'increment',value})
  };
  const authFactory=()=>auth;
  authFactory.Auth={Persistence:{LOCAL:'local'}};
  window.firebase={
    apps:[],
    initializeApp(){const app={name:'local',auth:authFactory,firestore};this.apps.push(app);return app;},
    auth:authFactory,firestore,
    analytics:()=>({logEvent(){},setUserProperties(){},setAnalyticsCollectionEnabled(){}})
  };
})();
