# Codec Arena

[Compare speech clips / 開始比較](https://eric-lam.com/codec-arena/) · [Try LibriSpeech 02](https://eric-lam.com/codec-arena/?sample=librispeech&clip=02&a=ima&b=ulaw&lang=en)

選一段語音、兩種不同設定，按「準備比較」，再用「播放 A」和「播放 B」在相同時間點切換。網址可以重開這組設定，也可以先複製文字記錄。內建音檔來自 Mimi 解碼結果。若要比較其他模型直接處理原音的結果，請準備相同片段的對應 WAV。

[Page source](index.html) · [Codec list](codecs.js) · [Comparison logic](arena.js) · [Tests](tests)

## Two ways to compare

- **Built in** · Choose a source and clip 00–02. Compare the bundled Mimi decode with a second pass through another codec, or compare two second passes. With the defaults, both A and B start from the same decoded samples.
- **Bring your own results** · Choose a local condition such as Vocos or EnCodec in each slot. Select the matching file for that condition. The page checks filename, WAV format and duration but cannot verify model identity or time alignment. Use files you are authorized to use. Files stay in the browser. A link saves settings only.

Select **Prepare pair**. Loading is explicit and never starts playback. The **Play A** and **Play B** buttons pause the other track and carry over its playback position. A position past the end restarts at zero. Native players support individual seeking. Use **Copy settings** to record the source ID, A/B names, rates, loaded durations and link. Keyboard users can Tab to controls and activate them with Enter or Space. Reselect local files after changing clips, switching languages or reloading.

## What the numbers mean

| Condition | Input | Measured or derived setting |
| --- | --- | --- |
| Mimi | Bundled decoded WAV | 24 kHz mono PCM16. The original model bitrate and checkpoint are unknown. |
| Mimi → IMA ADPCM | Same decoded WAV | 4 bits per sample, 96 kbit/s payload, predictor and step index start at zero. |
| Mimi → μ-law | Same decoded WAV | 8 bits per sample, 192 kbit/s payload, 14-bit linear input to the compander. |

The two browser codecs keep the source sample rate. The displayed rates describe the second encoding only, excluding headers. Both are decoded back to PCM16 for playback. The μ-law demonstration at 24 kHz is not an 8 kHz telephone stream. There is no loudness normalization, delay correction or blind scoring. This does not establish how the original neural codecs rank.

Algorithm references include [IMA ADPCM](https://wiki.multimedia.cx/index.php/IMA_ADPCM) and the [ITU-T G.711 companding standard](https://www.itu.int/rec/T-REC-G.711/en). The test vectors match Python 3.12 `audioop` with 16-bit PCM. IMA packs the earlier sample in the high nibble.

## Source and file mapping

The [previous table](https://github.com/voidful/codec-arena/blob/2a9c58bc31d01ba8244fe98d693d563ea254460e/index.html) labeled the 15 files in `audio/` as Mimi. Their filenames use `audio_decoded_audio_` followed by a clip name. The other 60 entries linked to a [Google Cloud endpoint requiring sign-in](https://cloud.google.com/storage/docs/request-endpoints#browser-downloads). On 2026-12-27 anonymous HEAD requests redirected to sign-in and corresponding public URLs returned 404. The page makes no requests to that bucket.

For local comparisons, use a 24 kHz mono 16-bit PCM WAV up to 4 MiB. For example, select `librispeech-02.wav` from each applicable folder. The interface shows the expected name. The folder itself is a hint and is not exposed by the file picker.

| Source | Filename stem |
| --- | --- |
| 新聞 | `taiwan_news_sample` |
| 甘味人生 | `hokkien_drama_sample` |
| 阿滴英文 | `rayduenglish_sample` |
| Hook | `hook_sample` |
| LibriSpeech | `librispeech` |

| Local condition | Historical folder |
| --- | --- |
| Original | `orig_audio` |
| EnCodec 24k | `encodec_resyn_audio` |
| Vocos | `vocos_resyn_audio` |
| SpeechTokenizer | `sptknr_resyn_audio` |

Each source can use every condition. Append `-00.wav`, `-01.wav` or `-02.wav` to its stem.

## Run locally

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [localhost](http://127.0.0.1:8000/). Serving over HTTP is necessary to load the bundled files. No npm install is required. Run `node --test tests/*.test.js` with Node 20 or newer to check synthetic vectors, WAV validation and all 15 file headers without playing the clips.
