(()=>{'use strict';
const canvas=document.getElementById('unity-canvas');
const loading=document.getElementById('loadingBlock');
const progress=document.getElementById('progress');
const status=document.getElementById('status');
const build='Build/slope-3-v25020303';
const failure=message=>{
  loading.hidden=false;
  progress.hidden=true;
  status.setAttribute('role','alert');
  status.textContent=location.protocol==='file:'?
    'Open this folder through a local web server. Unity WebGL cannot load its game files from a file:// address.':
    'The game could not start. Check that WebGL is enabled and all files in the game folder are present.';
  console.error('Slope 3 startup',message);
  if(parent!==window)parent.postMessage({channel:'arcade-player',type:'error',message:status.textContent},location.origin);
};
if(location.protocol==='file:'){failure('HTTP is required');return;}
if(typeof createUnityInstance!=='function'){failure('Unity loader is missing');return;}
const options={
  dataUrl:build+'.data.unityweb',
  frameworkUrl:build+'.framework.js.unityweb',
  codeUrl:build+'.wasm.unityweb',
  streamingAssetsUrl:'StreamingAssets',
  companyName:'azgames.io',
  productName:'Slope 3',
  productVersion:'25020303',
  matchWebGLToCanvasSize:true,
  devicePixelRatio:Math.min(window.devicePixelRatio||1,2),
  cacheControl:()=> 'must-revalidate',
  showBanner:(text,type)=>{if(type==='error')failure(text);else console.warn(text);}
};
Object.assign(window.config,options);
createUnityInstance(canvas,options,value=>{
  progress.value=value;
  status.textContent=value<.9?'Loading game files… '+Math.round(value*100)+'%':'Starting game…';
}).then(instance=>{
  window.unityInstance=instance;
  loading.hidden=true;
  canvas.focus();
  if(parent!==window)parent.postMessage({channel:'arcade-player',type:'opened'},location.origin);
}).catch(failure);
canvas.addEventListener('pointerdown',()=>canvas.focus());
})();
