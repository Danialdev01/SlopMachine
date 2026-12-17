import sys, json, subprocess, numpy as np
from faster_whisper import WhisperModel
# usage: python tools/transcribe.py voice.wav "Names, rare words, from your script"
p=sys.argv[1]
raw=subprocess.run(["ffmpeg","-v","quiet","-i",p,"-ac","1","-ar","16000","-f","f32le","-"],capture_output=True).stdout
m=WhisperModel("small.en", device="cpu", compute_type="int8")
segs,info=m.transcribe(np.frombuffer(raw,np.float32).copy(), word_timestamps=True, beam_size=5,
  initial_prompt=(sys.argv[2] if len(sys.argv) > 2 else None))
words=[{"w":w.word.strip(),"s":round(w.start,3),"e":round(w.end,3)} for s in segs for w in s.words]
json.dump(words,open(p.rsplit('.',1)[0]+"_words.json","w"),indent=0)
print(info.duration,len(words)); print(" ".join(x["w"] for x in words))

