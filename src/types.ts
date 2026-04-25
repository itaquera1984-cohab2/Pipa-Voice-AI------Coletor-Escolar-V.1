export type FluencyLevel = 
  | "Nível 1 (Não identifica sons)" 
  | "Nível 2 (Soletrar)" 
  | "Nível 3 (Silabar)" 
  | "Nível 4 (Palavras/Frases com hesitação)" 
  | "Leitor Iniciante" 
  | "Leitor Fluente" 
  | "Não Avaliado";

export type RecordingState = 'idle' | 'recording' | 'analyzing' | 'error';

export interface Metrics {
  words: number;
  time: number;
  ppm: number; 
}

export interface AssessmentHistory {
  date: string;
  ppm: number;
  status: string;
}

export interface Student {
  id: number;
  name: string;
  ra: string;
  ppm: number;
  status: FluencyLevel;
  scores?: Record<string, FluencyLevel>; // Stores level per evaluation period
  report: string;
  transcripts: [string, string, string];
  turma: string;
  school: string;
  nee: boolean;
  bf: boolean;
  history: AssessmentHistory[];
  audioUrls?: [string, string, string];
}

export interface IWindow extends Window {
  webkitSpeechRecognition: any;
  SpeechRecognition: any;
}
