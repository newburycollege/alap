# Universal assessment recordings

The 16 messages in `src/assessment/announcements.json` use one synthetic English voice. Each message has a clear local MP3. The first eight also have a version with three overlapping voices at fixed levels. The listening pace comparison uses the other eight clear recordings and changes playback speed with pitch preserved. The message and transcript use the same text. Audio starts on request and the text route remains available.

To reproduce the current clips, run `node scripts/generate-assessment-audio.mjs` with eSpeak NG and FFmpeg installed. `ESPEAK_BIN` and `ESPEAK_DATA_ROOT` can point to a local copy of eSpeak NG.

## Earlier milestone recordings

These synthetic recordings support testing. They use eSpeak NG English (UK) or Peninsular Spanish voices, and FFmpeg for encoding and mixing. Run `node scripts/generate-placeholder-audio.mjs` with `espeak-ng`, `ffmpeg` and `ffprobe` on the path. `ESPEAK_BIN` and `ESPEAK_DATA_ROOT` can select a local installation. The generator uses the exact scripts below from the two pack manifests.

Replace the corresponding files under `public/audio/` with licensed voice recordings of the same scripts. Keep clear speech and preserve pitch. The Spanish speed track targets about 7.8 syllables per second at 1.0× for the studio recording. Each speed clip should run about 8 to 10 seconds. The synthetic placeholders run about 9 seconds. Keep every MP3 stem within 100 KB. The café variant mixes three independent synthetic voices, and the pink variant uses FFmpeg's pink-noise generator.

To prepare a clear studio recording and adjust tempo without changing pitch:

```sh
ffmpeg -i studio.wav -af 'atempo=1.05' -ac 1 -ar 22050 -codec:a libmp3lame -b:a 40k output.mp3
```

Measure the input with `ffprobe` and set the `atempo` multiplier to the input duration divided by the intended duration. Use the generator's mixing filters for the masking variants. Update the corresponding WebVTT captions with the new sentence timings. The quiet clip's timings apply to all three acoustic mixes.

## General adult learning

### Speed clip

`core-adult-m06-speed.mp3`

> Tomorrow we will meet outside the library. Bring the notes from your last session and a short example you can share with the group.

### Acoustic masking clips

`core-adult-m06-quiet.mp3`, `core-adult-m06-pink.mp3`, `core-adult-m06-babble.mp3`

> The workshop begins at nine. Come in through the courtyard and bring your notebook. If you have time, read the worked example before the first activity.

### Proofreading read-aloud

`core-adult-m10-read-aloud.mp3`

> Please bring the projet notes to our meeting. The draft versions is ready for review. We need one approval before we share the link. The link was sent to the group this morning.

## Spanish language learning

### Speed clip

`sla-core-m06-speed.mp3`

> Mañana salimos temprano para visitar el mercado de la plaza. Lleva una bolsa grande y algo de dinero suelto porque queremos comprar fruta, pan y queso antes de coger el autobús de vuelta.

### Acoustic masking clips

`sla-core-m06-quiet.mp3`, `sla-core-m06-pink.mp3`, `sla-core-m06-babble.mp3`

> La clase empieza a las nueve. Entra por la puerta del patio y trae el cuaderno. Si tienes tiempo, lee el diálogo antes de la primera actividad.

### Proofreading read-aloud

`sla-core-m10-read-aloud.mp3`

> El sabado visitamos el mercado. Compramos dos tomates rojas y pan. Queríamos pagar con tarjeta, pero el puesto solo aceptaba efectivo. Salimos con la compra y fuimos a casa.
