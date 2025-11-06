
import { GoogleGenAI, Modality } from "@google/genai";

// It's crucial to handle the API key securely. Here we assume it's in environment variables.
const API_KEY = process.env.API_KEY;

if (!API_KEY) {
  // A more robust app might show a modal to the user to enter their key
  console.error("API_KEY is not set in environment variables.");
}

const ai = new GoogleGenAI({ apiKey: API_KEY! });

export const getGeminiAI = () => {
  if (!API_KEY) {
    throw new Error("API key not configured.");
  }
  return ai;
};

export const extractTextFromFile = async (base64Data: string, mimeType: string): Promise<string> => {
  try {
    const filePart = {
      inlineData: {
        mimeType: mimeType,
        data: base64Data,
      },
    };
    const textPart = {
      text: "Extract all text from this file, including any numbers or symbols. Present it clearly as a single block of text."
    };
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: { parts: [filePart, textPart] },
    });

    return response.text;
  } catch (error) {
    console.error("Error extracting text from file:", error);
    return "Error: Could not extract text from the file.";
  }
};

export const getChatResponse = async (prompt: string, userName: string): Promise<string> => {
    try {
        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: prompt,
            config: {
                systemInstruction: `You are a friendly and helpful AI assistant. The user's name is ${userName}. Be conversational and address them by their name when appropriate.`
            }
        });
        return response.text;
    } catch (error) {
        console.error("Error getting chat response:", error);
        return "Sorry, I encountered an error trying to respond.";
    }
};

export const generateSpeechFromText = async (text: string): Promise<string | null> => {
  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-preview-tts",
      contents: [{ parts: [{ text: `Say: ${text}` }] }],
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Kore' },
            },
        },
      },
    });
    
    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (base64Audio) {
      return base64Audio;
    }
    return null;
  } catch (error) {
    console.error("Error generating speech:", error);
    return null;
  }
};
