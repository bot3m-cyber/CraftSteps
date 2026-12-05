const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const core=require('../core.js');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');

test('cinematic step guide is connected to real CraftSteps blocks and materials',()=>{
  const script=read('cinematic.js');
  assert.match(script,/core\.stepState\(b,st\.step\)/);
  assert.match(script,/data\.current/);
  assert.match(script,/data\.placed/);
  assert.match(script,/core\.countMaterials/);
  assert.match(script,/visuals\.draw\(canvas,b/);
  assert.match(script,/assets\.load\(file\)/);
  const build=core.builds[0];
  const first=core.stepState(build,1);
  assert.ok(first.placed.length>=1);
  assert.equal(first.current.length,build.steps[0].blocks.length);
});

test('step guide includes fixed navigation, material icons, static and rotating 3D views',()=>{
  const html=read('cinematic.html'),css=read('cinematic.css'),js=read('cinematic.js');
  assert.match(html,/cinematic\.js/);
  assert.match(css,/\.cs-step-footer\{position:fixed/);
  assert.match(js,/Zurück/);
  assert.match(js,/Weiter/);
  assert.match(js,/data-material/);
  assert.match(js,/switch-mode/);
  assert.match(css,/touch-action:none/);
});

test('Android package is a local offline WebView app with user-selected file support',()=>{
  const java=read('android/app/src/main/java/com/bot3m/craftsteps/MainActivity.java');
  const xml=read('android/app/src/main/AndroidManifest.xml');
  const gradle=read('android/app/build.gradle');
  const yaml=read('.github/workflows/android-apk.yml');
  assert.match(java,/WebViewAssetLoader/);
  assert.match(java,/setDomStorageEnabled\(true\)/);
  assert.match(java,/onShowFileChooser/);
  assert.match(java,/FileChooserParams\.parseResult/);
  assert.match(java,/\/assets\/cinematic\.html/);
  assert.match(xml,/android\.permission\.INTERNET/);
  assert.match(gradle,/applicationId 'com\.bot3m\.craftsteps'/);
  assert.match(yaml,/assembleDebug/);
  assert.match(yaml,/apksigner/);
  assert.match(yaml,/CraftSteps-v0\.12\.0\.apk/);
});

test('all offline page and stylesheet references exist for APK packaging',()=>{
  const manifest=read('.github/workflows/android-apk.yml');
  const sources=[
    'cinematic.html','cinematic.css','cinematic.js','index.html','studio.html',
    'image-guide.html','image-studio.html','core.js','schem.js',
    'draft-store.js','vanilla-assets.js','block-visuals.js','styles.css',
    'image-guides.js','image-studio.js','image-guide.js','manifest.json','sw.js'
  ];
  for(const name of sources){
    assert.ok(fs.existsSync(path.join(__dirname,'..',name)),name);
    assert.ok(manifest.includes(name),name+' missing from APK');
  }
});

test('native Android original Minecraft assets require an explicit download and remain private with integrity verification',()=>{
  const java=read('android/app/src/main/java/com/bot3m/craftsteps/MainActivity.java');
  const js=read('cinematic.js');
  assert.match(java,/addJavascriptInterface\(new OfficialAssetsBridge\(\), "CraftStepsAndroid"\)/);
  assert.match(java,/@JavascriptInterface\s+public void downloadOfficialClient\(\)/);
  assert.match(java,/CLIENT_SHA256/);
  assert.match(java,/MessageDigest\.getInstance\("SHA-256"\)/);
  assert.match(java,/new File\(getFilesDir\(\), "minecraft-assets"\)/);
  assert.match(java,/addPathHandler\("\/assets\/minecraft\/",/);
  assert.match(java,/conn\.setInstanceFollowRedirects\(false\)/);
  assert.match(js,/androidAssets\.downloadOfficialClient\(\)/);
  assert.match(js,/restoreAndroidAssets\(\)/);
  assert.match(js,/assets\.load\(jar,\{persist:false,restored:true\}\)/);
  assert.match(js,/data-action="assets-help"/);
  assert.doesNotMatch(read('.github/workflows/android-apk.yml'),/cp .*client\.jar/);
});
