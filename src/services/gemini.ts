import { GoogleGenAI, Type } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

export async function moderateContent(content: string, type: 'text' | 'image' | 'video', mediaData?: string): Promise<{ isAppropriate: boolean; reason?: string }> {
  const model = ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: [
      {
        parts: [
          { text: `Analyze the following ${type} content for a children-friendly application. 
          Check for: violence, sexual content, hate speech, bullying, or any toxic behavior.
          If it is inappropriate, provide a reason.
          Return a JSON object with 'isAppropriate' (boolean) and 'reason' (string, optional).` },
          ...(type === 'text' ? [{ text: content }] : []),
          ...(mediaData ? [{ inlineData: { mimeType: type === 'image' ? 'image/jpeg' : 'video/mp4', data: mediaData } }] : [])
        ]
      }
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          isAppropriate: { type: Type.BOOLEAN },
          reason: { type: Type.STRING }
        },
        required: ["isAppropriate"]
      }
    }
  });

  try {
    const response = await model;
    const result = JSON.parse(response.text || "{}");
    return {
      isAppropriate: result.isAppropriate ?? true,
      reason: result.reason
    };
  } catch (error) {
    console.error("Moderation error:", error);
    return { isAppropriate: true }; // Default to safe if AI fails
  }
}
