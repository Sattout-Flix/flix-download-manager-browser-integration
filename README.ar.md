[English](README.md) · **العربية**

<div dir="rtl">

<p align="center"><img src="docs/youtube.webp" alt="زر التنزيل على فيديو يوتيوب ومعه قائمة الجودات" width="860"></p>

<h1 align="center">إضافة المتصفح لـ Flix Download Manager</h1>
<p align="center"><b>بتحوّل تنزيلات متصفحك على <a href="https://github.com/Sattout-Flix/flix-download-manager">Flix Download Manager</a>.</b></p>

ما في داعي تنزّلها من هون، لأنها جاية مع البرنامج: افتح *الأدوات*، بعدها *تثبيت إضافة المتصفح*، واتبع الخطوات الثلاثة.

## شو بتعمل

- **زر تنزيل على فيديوهات يوتيوب**، بكل الجودات من 144p لحد 4K، ومعها MP3 وM4A
- **بتلقط التنزيلات** حسب نوع الملف، وبتترك المواقع اللي ما بدك ياها
- **الروابط المحددة**: حدد نص فيه روابط ونزّلها كلها سوا
- **زر تنزيل فوق الفيديو بالصفحات التانية**، حتى لو المشغّل جوّا إطار. بيلاقي بث HLS وDASH لحاله، حتى لو الصوت منفصل، وبيعرض جودات الفيديو اللي فوقه. البث المشفّر ما بيطلعله زر، لأن البرنامج ما بينزّله

اضغط أيقونة الإضافة لتشغّل أو توقّف أي وحدة منهم. الإضافة بتحكي مع البرنامج على جهازك، ومع حدا غيره لا.

## ابنيها بنفسك

بدك [Node.js](https://nodejs.org) 22.

<div dir="ltr">

```bash
npm ci
npm run build:chrome    # the extension, in dist/chrome
npm run pack:chrome     # the same as a zip
```

</div>

قيمة `key` بالـ manifest بتعطي الإضافة معرّفها `lofpembkagoccmlmbmndjdodiiljbhgj`. البرنامج مربوط بهالمعرّف، فلا تغيّرها.

## شكر ورخصة

نسخة معدّلة من [AB Download Manager Browser Integration](https://github.com/amir1376/ab-download-manager-browser-integration) لصاحبها [AmirHossein Abdolmotallebi](https://github.com/amir1376)، برخصة [Apache License 2.0](LICENSE). اللي تغيّر: الاسم والشعار والشكل والمعرّفات، وزر التنزيل على فيديوهات يوتيوب.

الفيديو اللي بالصورة هو *Big Buck Bunny* من [Blender Foundation](https://peach.blender.org) (CC BY 3.0). والإضافة ما إلها علاقة بـ AB Download Manager ولا يوتيوب ولا Google.

</div>
