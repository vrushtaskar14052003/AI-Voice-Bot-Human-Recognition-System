
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { extractTextFromFile, generateSpeechFromText, getChatResponse } from './services/geminiService';
import { ChatMessage } from './types';
import { decode, decodeAudioData, blobToBase64 } from './utils/audioUtils';
import { MicIcon, StopIcon, UploadIcon, UserIcon, BotIcon, Spinner, SpeakerIcon, SendIcon } from './components/Icons';

// Web Speech API interface
interface SpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start(): void;
  stop(): void;
  onresult: (event: any) => void;
  onerror: (event: any) => void;
  onend: () => void;
}

const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
const recognition: SpeechRecognition | null = SpeechRecognition ? new SpeechRecognition() : null;

if (recognition) {
  recognition.continuous = false;
  recognition.interimResults = false;
  recognition.lang = 'en-US';
}


// --- Welcome Screen Component ---
const WelcomeScreen: React.FC<{ onNameSubmit: (name: string) => void }> = ({ onNameSubmit }) => {
  const [name, setName] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim()) {
      onNameSubmit(name.trim());
    }
  };

  return (
    <div className="flex items-center justify-center h-screen bg-gray-900">
      <div className="text-center p-8 bg-gray-800 rounded-2xl shadow-2xl max-w-sm w-full">
        <h1 className="text-3xl font-bold mb-2 text-cyan-400">AI Voice Assistant</h1>
        <p className="text-gray-400 mb-6">Powered by Gemini</p>
        <form onSubmit={handleSubmit}>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="What should I call you?"
            className="w-full px-4 py-3 bg-gray-700 border border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-cyan-500 text-white"
          />
          <button
            type="submit"
            disabled={!name.trim()}
            className="w-full mt-4 px-4 py-3 bg-cyan-600 text-white font-bold rounded-lg hover:bg-cyan-700 disabled:bg-gray-500 disabled:cursor-not-allowed transition-colors duration-300"
          >
            Start Session
          </button>
        </form>
      </div>
    </div>
  );
};

// --- Chat Message Component ---
const ChatBubble: React.FC<{ message: ChatMessage }> = ({ message }) => {
  const isUser = message.sender === 'user';
  return (
    <div className={`flex items-start gap-3 my-4 ${isUser ? 'justify-end' : 'justify-start'}`}>
      {!isUser && <div className="w-10 h-10 rounded-full bg-gray-700 flex items-center justify-center flex-shrink-0"><BotIcon className="w-6 h-6 text-cyan-400" /></div>}
      <div className={`max-w-xl p-4 rounded-2xl ${isUser ? 'bg-cyan-700 rounded-br-none' : 'bg-gray-700 rounded-bl-none'}`}>
        <p className="whitespace-pre-wrap">{message.text}</p>
      </div>
       {isUser && <div className="w-10 h-10 rounded-full bg-gray-700 flex items-center justify-center flex-shrink-0"><UserIcon className="w-6 h-6 text-gray-300" /></div>}
    </div>
  );
};


export default function App() {
  const [userName, setUserName] = useState<string | null>(null);
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [uploadedImage, setUploadedImage] = useState<string | null>(null);
  const [ocrText, setOcrText] = useState<string>('');
  const [isProcessingOcr, setIsProcessingOcr] = useState(false);
  const [isBotSpeaking, setIsBotSpeaking] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [typedMessage, setTypedMessage] = useState("");
  const [knowledgeBase, setKnowledgeBase] = useState<{ question: string; answer: string }[]>([]);

  const audioContext = useRef<AudioContext | null>(null);
  const currentAudioSource = useRef<AudioBufferSourceNode | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch('/knowledge.json')
      .then(response => response.json())
      .then(data => setKnowledgeBase(data.qa_pairs))
      .catch(error => console.error("Failed to load knowledge base:", error));
  }, []);
  
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatHistory]);
  
  const playAudio = useCallback(async (base64Audio: string) => {
    if (!audioContext.current) {
      audioContext.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
    }
    
    if (currentAudioSource.current) {
      currentAudioSource.current.stop();
    }
    
    setIsBotSpeaking(true);
    const audioBuffer = await decodeAudioData(decode(base64Audio), audioContext.current, 24000, 1);
    const source = audioContext.current.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(audioContext.current.destination);
    source.onended = () => {
      setIsBotSpeaking(false);
      currentAudioSource.current = null;
    };
    source.start(0);
    currentAudioSource.current = source;
  }, []);

  const speakText = useCallback(async (text: string) => {
    const audioData = await generateSpeechFromText(text);
    if (audioData) {
      await playAudio(audioData);
    }
  }, [playAudio]);

  const handleNameSubmit = (name: string) => {
    setUserName(name);
    const welcomeText = `Hello, ${name}! How can I help you today? You can ask me a question with your voice or by typing. You can also upload an image or PDF to extract text.`;
    setChatHistory([{id: 'welcome', sender: 'model', text: welcomeText}])
    speakText(welcomeText);
  };
  
  const handleUserRequest = useCallback(async (text: string) => {
    if (!text || !userName) return;

    setChatHistory(prev => [...prev, { id: Date.now().toString(), sender: 'user', text }]);
    
    const lowerCaseText = text.toLowerCase().trim();
    const knownAnswer = knowledgeBase.find(qa => lowerCaseText.includes(qa.question))?.answer;
    
    let botResponseText: string;

    if (knownAnswer) {
      botResponseText = knownAnswer;
    } else {
      botResponseText = await getChatResponse(text, userName);
    }
    
    setChatHistory(prev => [...prev, { id: Date.now().toString() + 'm', sender: 'model', text: botResponseText }]);
    await speakText(botResponseText);
  }, [userName, knowledgeBase, speakText]);


  const handleOcr = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setIsProcessingOcr(true);
    setOcrText('');
    setUploadedImage(null);
    if(currentAudioSource.current) {
        currentAudioSource.current.stop();
    }
    
    const reader = new FileReader();
    reader.onload = async (e) => {
      const fileUrl = e.target?.result as string;
      setUploadedImage(fileUrl);
      
      const base64Data = await blobToBase64(file);
      const result = await extractTextFromFile(base64Data, file.type);
      setOcrText(result);
      setIsProcessingOcr(false);
      if(!result.startsWith('Error:')) {
        await speakText(`Here is the text I found: ${result}`);
      } else {
        await speakText(result);
      }
    };
    reader.readAsDataURL(file);
  };
  
  // --- Voice Input Handling ---
  useEffect(() => {
    if (!recognition) return;

    recognition.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript;
      handleUserRequest(transcript);
    };

    recognition.onerror = (event: any) => {
      console.error('Speech recognition error:', event.error);
      setIsListening(false);
    };
    
    recognition.onend = () => {
      setIsListening(false);
    };
  }, [handleUserRequest]);

  const toggleListening = () => {
    if (!recognition) {
        alert("Speech recognition is not supported in your browser.");
        return;
    }
    if (isListening) {
      recognition.stop();
    } else {
      if(isBotSpeaking && currentAudioSource.current) {
          currentAudioSource.current.stop();
      }
      setIsListening(true);
      recognition.start();
    }
  };

  const handleSendTypedMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (typedMessage.trim()) {
      handleUserRequest(typedMessage.trim());
      setTypedMessage("");
    }
  };

  if (!userName) {
    return <WelcomeScreen onNameSubmit={handleNameSubmit} />;
  }

  return (
    <div className="flex flex-col h-screen font-sans bg-gray-900">
      <header className="p-4 bg-gray-800/50 backdrop-blur-sm border-b border-gray-700 shadow-lg">
        <h1 className="text-xl font-bold text-center text-cyan-400">AI Voice Assistant</h1>
        <p className="text-center text-gray-400 text-sm">Welcome, {userName}</p>
      </header>
      
      <main className="flex-1 overflow-hidden grid grid-cols-1 lg:grid-cols-2 gap-4 p-4">
        {/* Chat Panel */}
        <div className="flex flex-col bg-gray-800 rounded-xl overflow-hidden h-full">
          <div className="flex-1 overflow-y-auto p-4">
            {chatHistory.map((msg) => <ChatBubble key={msg.id} message={msg} />)}
            {isBotSpeaking && <div className="flex items-start gap-3 my-4 justify-start"><div className="w-10 h-10 rounded-full bg-gray-700 flex items-center justify-center flex-shrink-0"><BotIcon className="w-6 h-6 text-cyan-400" /></div><div className="max-w-xl p-4 rounded-2xl bg-gray-700 rounded-bl-none"><Spinner className="w-5 h-5" /></div></div>}
            <div ref={chatEndRef} />
          </div>
          <form onSubmit={handleSendTypedMessage} className="p-4 border-t border-gray-700 flex items-center gap-3">
            <input 
              type="text"
              value={typedMessage}
              onChange={(e) => setTypedMessage(e.target.value)}
              placeholder="Type a message..."
              className="flex-1 px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-cyan-500 text-white"
              disabled={isBotSpeaking || isListening}
            />
            <button type="submit" className="p-2 rounded-full text-white bg-cyan-600 hover:bg-cyan-700 disabled:bg-gray-500" disabled={!typedMessage.trim() || isBotSpeaking || isListening}>
              <SendIcon className="w-6 h-6" />
            </button>
          </form>
        </div>

        {/* OCR Panel */}
        <div className="flex flex-col bg-gray-800 rounded-xl overflow-hidden h-full">
          <h2 className="text-lg font-semibold p-4 border-b border-gray-700">File Text Extraction (OCR)</h2>
          <div className="flex-1 overflow-y-auto p-4 flex flex-col items-center justify-center">
            {uploadedImage ? (
              <div className="w-full h-full flex flex-col">
                <div className="flex-shrink-0 mb-4 h-1/3 flex items-center justify-center">
                    {uploadedImage.startsWith('data:image') ?
                        <img src={uploadedImage} alt="Uploaded" className="max-w-full max-h-full object-contain mx-auto rounded-lg" />
                        : <div className="text-center p-4 bg-gray-900 rounded-lg">PDF file uploaded. Extracting text...</div>
                    }
                </div>
                <div className="flex-1 bg-gray-900 rounded-lg p-4 overflow-y-auto">
                   <div className="flex items-center justify-between mb-2">
                    <h3 className="font-bold text-cyan-400">Extracted Text:</h3>
                    <button
                      onClick={() => ocrText && speakText(`Here is the text I found: ${ocrText}`)}
                      disabled={!ocrText || isBotSpeaking || isProcessingOcr}
                      className="p-1 rounded-full text-gray-400 hover:bg-gray-700 hover:text-cyan-400 disabled:text-gray-600 disabled:bg-gray-800 disabled:cursor-not-allowed transition-colors"
                      aria-label="Read text aloud"
                    >
                      <SpeakerIcon className={`w-6 h-6 ${isBotSpeaking ? 'text-cyan-400 animate-pulse' : ''}`} />
                    </button>
                  </div>
                  {isProcessingOcr ? (
                    <div className="flex items-center justify-center h-full">
                       <Spinner className="w-8 h-8 text-cyan-500" />
                    </div>
                  ) : (
                    <pre className="whitespace-pre-wrap text-gray-300 text-sm">{ocrText}</pre>
                  )}
                </div>
              </div>
            ) : (
              <div className="text-center text-gray-500">
                <p>Upload an image or PDF to get started.</p>
                <p className="text-sm">Click the upload icon below.</p>
              </div>
            )}
          </div>
        </div>
      </main>

      <footer className="p-4 bg-gray-800/50 backdrop-blur-sm border-t border-gray-700 flex justify-center items-center gap-6">
        <button
          onClick={toggleListening}
          className={`w-16 h-16 rounded-full flex items-center justify-center transition-all duration-300 ${
            isListening ? 'bg-red-600 hover:bg-red-700 animate-pulse' : 'bg-cyan-600 hover:bg-cyan-700'
          }`}
          disabled={isBotSpeaking || !recognition}
        >
          {isListening ? <StopIcon className="w-8 h-8" /> : <MicIcon className="w-8 h-8" />}
        </button>
        
        <div className="relative">
            <input 
                type="file"
                id="fileUpload"
                accept="image/*,application/pdf"
                onChange={handleOcr}
                className="absolute w-full h-full opacity-0 cursor-pointer"
                disabled={isProcessingOcr || isBotSpeaking}
            />
            <label 
                htmlFor="fileUpload"
                className={`w-16 h-16 rounded-full flex items-center justify-center transition-colors duration-300 cursor-pointer ${isProcessingOcr || isBotSpeaking ? 'bg-gray-600 cursor-not-allowed' : 'bg-gray-600 hover:bg-gray-700'}`}
            >
              {isProcessingOcr ? <Spinner className="w-8 h-8" /> : <UploadIcon className="w-8 h-8" />}
            </label>
        </div>
      </footer>
    </div>
  );
}
