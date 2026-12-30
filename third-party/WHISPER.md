# Optional offline transcription engine
Portable full builds include selected unmodified x64 runtime files from upstream whisper.cpp v1.8.3 and a quantized multilingual Whisper base Q5_1 model.
- https://github.com/ggml-org/whisper.cpp/releases/tag/v1.8.3
- Archive whisper-bin-x64.zip: SHA-256 d824b1e37599f882b396e73f1ee0bfd5d0529f700314c48311dcbd00b803321d
- https://huggingface.co/ggerganov/whisper.cpp/blob/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-base-q5_1.bin
- Model SHA-256 422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898
- Both are MIT-licensed; full notices in package's Whisper folder. Source repositories retain their respective copyright.
Copy whisper-cli.exe, whisper.dll, ggml.dll, ggml-base.dll, ggml-cpu.dll and ggml-base-q5_1.bin to a Whisper directory beside the application exe. No executable/model needs to be committed to GitHub. Model output is a draft, and physical Windows execution has not been verified. Official MSVC x64 runtime may be required.
