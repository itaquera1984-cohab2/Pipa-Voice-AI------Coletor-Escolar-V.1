import { GoogleGenerativeAI } from "@google/generative-ai";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || "");

export const analyzeReadingFluency = async (transcript: string, studentName: string) => {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY não configurada.");
  }

  const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });

  const prompt = `
    Aja como um Transcritor Fonético de Alta Fidelidade para avaliação de alfabetização. Sua missão é capturar cada emissão sonora da criança com sensibilidade máxima.
    
    Analise a seguinte transcrição de leitura do aluno ${studentName} seguindo o PROTOCOLO PEDAGÓGICO CAEd (PIPA VOICE AI).
    Texto Transcrito: "${transcript}"
    
    DIRETRIZES DE ANÁLISE:
    1. SENSIBILIDADE (OUVIDO): Não descarte sons de baixa amplitude, sussurros, hesitações ou soletração inicial. Priorize a identificação de fonemas mesmo se incompletos.
    2. FILTRO DE REPETIÇÃO: Se a criança repetir a mesma palavra (ex: 'casa... casa'), conte apenas uma unidade correta.
    3. VALIDAÇÃO DE CORREÇÃO: Se a criança gaguejar e depois pronunciar corretamente, valide a pronúncia correta, mas considere o tempo total para análise de ritmo.
    
    CRITÉRIOS DE CLASSIFICAÇÃO CAEd:
    - NÍVEL 1 (Não identifica sons): Silêncio ou ruídos sem formação de fonemas.
    - NÍVEL 2 (Soletrar): Gap de silêncio entre fonemas de uma mesma palavra (ex: 'c-a-s-a').
    - NÍVEL 3 (Silabar): Emissão de blocos silábicos sem entonação de frase (ex: 'ca-sa').
    - NÍVEL 4 (Palavras/Frases com hesitação): Unidades completas com pausas longas entre elas.
    - LEITOR INICIANTE: Leitura de texto com pausas e compreensão parcial.
    - LEITOR FLUENTE: Leitura com ritmo, entonação e fluidez (Prosódia).

    Por favor, forneça um relatório técnico curto incluindo:
    1. Classificação exata.
    2. Estimativa de precisão (%).
    3. Análise de Ritmo e Prosódia (identificando soletração/silabação se houver).
    4. Recomendação pedagógica.
    
    Responda em formato de texto estruturado. Se detectar predominância de Nível 2 ou 3, destaque isso no início do relatório.
  `;

  try {
    const result = await model.generateContent(prompt);
    const response = await result.response;
    return response.text();
  } catch (error) {
    console.error("Erro na análise do Gemini:", error);
    return "Não foi possível gerar o diagnóstico no momento.";
  }
};
