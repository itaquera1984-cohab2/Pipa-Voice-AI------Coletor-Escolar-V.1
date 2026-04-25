import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
  Mic, Square, Zap, Users, PlusCircle, Building2, 
  ShieldAlert, BarChart3, Trash2, AlertCircle, Edit2, 
  Activity, LogOut, ChevronRight, Check, Map, CloudUpload, HelpCircle, TrendingUp
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Label, BarChart, Bar, XAxis, YAxis, CartesianGrid } from 'recharts';
import { Student, FluencyLevel, RecordingState } from '../types';
import { analyzeReadingFluency } from '../services/geminiService';
import { supabase } from '../lib/supabase';

interface SchoolCollectorProps {
  authenticatedUser: any;
  onSignOut: () => void;
}

const SchoolCollector: React.FC<SchoolCollectorProps> = ({ authenticatedUser, onSignOut }) => {
    const [user, setUser] = useState<any>({ 
      name: authenticatedUser?.user_metadata?.full_name || authenticatedUser?.email || 'Usuário', 
      school: authenticatedUser?.user_metadata?.school || 'Escola Municipal de Atibaia' 
    });
    const [students, setStudents] = useState<Student[]>([]);
    const [availableClasses, setAvailableClasses] = useState<string[]>(["1º Ano A", "2º Ano B"]);
    const [currentClass, setCurrentClass] = useState<string>("1º Ano A");
    const [currentEvaluationPeriod, setCurrentEvaluationPeriod] = useState<string>("Entrada"); // Novo estado
    const [viewStudentId, setViewStudentId] = useState<number | null>(null);
    const [etapa, setEtapa] = useState("Entrada");
    const [setor, setSetor] = useState("SETOR 1");
    const [isAddingClass, setIsAddingClass] = useState(false);
    const [newClassName, setNewClassName] = useState("");
    const [isDeleteClassModalOpen, setIsDeleteClassModalOpen] = useState(false);
    const [classToDelete, setClassToDelete] = useState<string | null>(null);
    const [isPedagogicModalOpen, setIsPedagogicModalOpen] = useState(false);
    const [identifiedPattern, setIdentifiedPattern] = useState<"Soletrar" | "Silabar">("Soletrar");
    const [activeTab, setActiveTab] = useState<"coleta" | "evolucao">("coleta");

    // Estados da Coleta
    const [currentStep, setCurrentStep] = useState<0 | 1 | 2>(0);
    const [recordingState, setRecordingState] = useState<RecordingState>('idle');
    const [timer, setTimer] = useState(0);
    const [transcript, setTranscript] = useState("");
    const [isDiagnosisPending, setIsDiagnosisPending] = useState(false);

    const recognitionRef = useRef<any>(null);
    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const audioChunksRef = useRef<Blob[]>([]);
    const timerIntervalRef = useRef<NodeJS.Timeout | null>(null);

    // Carregamento Inicial
    useEffect(() => {
        setStudents([
            { 
              id: 1, name: "ALICE ALMEIDA", ra: "12345-X", ppm: 85, status: "Leitor Fluente", 
              scores: { "Entrada": "Leitor Iniciante", "Simulado 1": "Leitor Fluente" },
              transcripts: ["","",""], report: "Excelente fluência.", turma: "1º Ano A", school: user.school, nee: true, bf: false, history: [] 
            },
            { 
              id: 2, name: "BRUNO COSTA", ra: "67890-Y", ppm: 0, status: "Não Avaliado", 
              scores: { "Entrada": "Nível 1 (Não identifica sons)" },
              transcripts: ["","",""], report: "", turma: "1º Ano A", school: user.school, nee: false, bf: true, history: [] 
            },
        ]);
    }, []);

    // Sincroniza status com o período selecionado
    useEffect(() => {
        setStudents(prev => prev.map(s => ({
            ...s,
            status: s.scores?.[currentEvaluationPeriod] || "Não Avaliado"
        })));
    }, [currentEvaluationPeriod]);

    // --- FUNÇÕES DE STORAGE ---
    const uploadAudioToSupabase = async (audioBlob: Blob, student: Student, step: number) => {
        try {
            const fileName = `${student.name}_${new Date().toISOString().split('T')[0]}_step${step}.mp3`.replace(/\s+/g, '_');
            const path = `${user.school}/${currentClass}/${fileName}`;

            const { data, error } = await supabase.storage
                .from('simulados-audios')
                .upload(path, audioBlob, {
                    contentType: 'audio/mpeg',
                    upsert: true
                });

            if (error) throw error;

            // Obter URL pública
            const { data: { publicUrl } } = supabase.storage
                .from('simulados-audios')
                .getPublicUrl(path);

            return publicUrl;
        } catch (error) {
            console.error('Erro no upload do áudio:', error);
            return null;
        }
    };

    const addStudent = () => {
        const newStudent: Student = {
            id: Date.now(), 
            name: "NOVO ALUNO", 
            ra: "00000-0", 
            ppm: 0, 
            status: "Não Avaliado", 
            transcripts: ["","",""], 
            report: "", 
            turma: currentClass, 
            school: user.school, 
            nee: false, 
            bf: false,
            history: []
        };
        setStudents([...students, newStudent]);
        setViewStudentId(newStudent.id);
    };

    const updateStudent = (id: number, field: keyof Student, value: any) => {
        setStudents(prev => prev.map(s => {
            if (s.id === id) {
                const updated = { ...s, [field]: value };
                if (field === 'status') {
                   updated.scores = { ...(s.scores || {}), [currentEvaluationPeriod]: value };
                }
                return updated;
            }
            return s;
        }));
    };

    const addClass = () => {
        setIsAddingClass(true);
        setNewClassName("");
    };

    const confirmAddClass = () => {
        const trimmedName = newClassName.trim();
        if (trimmedName === "") {
            return;
        }
        if (availableClasses.includes(trimmedName)) {
            alert(`A turma "${trimmedName}" já existe!`);
            return;
        }

        setAvailableClasses(prev => [...prev, trimmedName]);
        setCurrentClass(trimmedName);
        setIsAddingClass(false);
    };

    const deleteClass = (e: React.MouseEvent, className: string) => {
        e.stopPropagation();
        if (availableClasses.length <= 1) {
            alert("Não é possível excluir a única turma.");
            return;
        }
        setClassToDelete(className);
        setIsDeleteClassModalOpen(true);
    };

    const confirmDeleteClass = () => {
        if (!classToDelete) return;

        setStudents(prev => prev.filter(s => s.turma !== classToDelete));
        const updated = availableClasses.filter(c => c !== classToDelete);
        setAvailableClasses(updated);

        if (currentClass === classToDelete) {
            setCurrentClass(updated[0]);
        }
        setClassToDelete(null);
        setIsDeleteClassModalOpen(false);
        alert(`Turma "${classToDelete}" excluída com sucesso!`);
    };

    const cancelDeleteClass = () => {
        setClassToDelete(null);
        setIsDeleteClassModalOpen(false);
    };

    const renameClass = (e: React.MouseEvent, oldName: string) => {
        e.stopPropagation();
        const newName = window.prompt("Novo nome para a turma:", oldName);
        if (newName && newName.trim() !== "" && newName !== oldName) {
            setAvailableClasses(prev => prev.map(c => c === oldName ? newName.trim() : c));
            setStudents(prev => prev.map(s => s.turma === oldName ? { ...s, turma: newName.trim() } : s));
            setCurrentClass(newName.trim());
        }
    };

    const filterRepetitions = (text: string) => {
        const words = text.trim().split(/\s+/).filter(Boolean);
        if (words.length === 0) return "";
        
        const filtered = [];
        for (let i = 0; i < words.length; i++) {
            // Se a palavra atual é igual à anterior (ignorando case), pulamos (deduplicação inteligente)
            if (i > 0 && words[i].toLowerCase() === words[i - 1].toLowerCase()) {
                continue;
            }
            filtered.push(words[i]);
        }
        return filtered.join(" ");
    };

    const closePedagogicModal = () => setIsPedagogicModalOpen(false);

    const confirmLevel = () => {
        if (viewStudentId) {
            const level = identifiedPattern === "Soletrar" ? "Nível 2 (Soletrar)" : "Nível 3 (Silabar)";
            updateStudent(viewStudentId, 'status', level);
            alert(`Classificação "${level}" aplicada automaticamente conforme Protocolo CAEd.`);
            setIsPedagogicModalOpen(false);
            stopRecording();
        }
    };

    // --- LÓGICA DE COLETA ---

    const startRecording = async () => {
        const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
        if (!SpeechRecognition) return alert("Navegador não suportado.");
        
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            mediaRecorderRef.current = new MediaRecorder(stream);
            audioChunksRef.current = [];

            mediaRecorderRef.current.ondataavailable = (event) => {
                if (event.data.size > 0) {
                    audioChunksRef.current.push(event.data);
                }
            };

            mediaRecorderRef.current.onstop = async () => {
                const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/mpeg' });
                const currentStudent = students.find(s => s.id === viewStudentId);
                if (currentStudent && audioBlob.size > 0) {
                    const publicUrl = await uploadAudioToSupabase(audioBlob, currentStudent, currentStep);
                    if (publicUrl) {
                        setStudents(prev => prev.map(s => {
                            if (s.id === viewStudentId) {
                                const urls = s.audioUrls ? [...s.audioUrls] : ["", "", ""];
                                urls[currentStep] = publicUrl;
                                return { ...s, audioUrls: urls as [string, string, string] };
                            }
                            return s;
                        }));
                    }
                }
                
                // Stop all tracks in stream
                stream.getTracks().forEach(track => track.stop());
            };

            mediaRecorderRef.current.start();
        } catch (err) {
            console.error("Erro ao acessar microfone:", err);
            return alert("Erro ao acessar o microfone. Verifique as permissões.");
        }
        
        setTimer(0); 
        setTranscript(""); 
        setRecordingState('recording');
        
        recognitionRef.current = new SpeechRecognition();
        recognitionRef.current.continuous = true;
        recognitionRef.current.interimResults = true;
        recognitionRef.current.lang = 'pt-BR';
        
        recognitionRef.current.onresult = (e: any) => {
            let text = ""; 
            for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
            
            // Deduplicação e filtragem
            const filteredText = filterRepetitions(text);
            setTranscript(filteredText);

            // GATILHO DE INTERFACE (Alta Fidelidade): Detecção de padrões CAEd
            const rawWords = text.trim().split(/\s+/);
            
            // Detecção de Soletração (Nível 2): Sequência de letras isoladas
            const isolatedLetters = rawWords.filter(w => w.length === 1 && /[a-zA-Záàâãéèêíïóôõöúç]/.test(w)).length;
            
            // Detecção de Silabação (Nível 3): Fragmentos com hifens ou pequenas partes
            const hasSyllables = text.includes('-') || rawWords.some(w => w.length === 2 && !['ao', 'da', 'do', 'na', 'no', 'em', 'um'].includes(w.toLowerCase()));

            if (isolatedLetters >= 4 || hasSyllables) {
                if (!isPedagogicModalOpen) {
                    // PAUSA AUTOMÁTICA para confirmação pedagógica
                    if (recognitionRef.current) recognitionRef.current.stop();
                    if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
                    setRecordingState('idle');

                    setIdentifiedPattern(isolatedLetters >= 4 ? "Soletrar" : "Silabar");
                    setIsPedagogicModalOpen(true);
                }
            }
        };
        
        recognitionRef.current.start();
        
        timerIntervalRef.current = setInterval(() => {
            setTimer(t => { 
                if (t >= 59) { 
                    stopRecording(true); 
                    return 60; 
                }
                return t + 1;
            });
        }, 1000);
    };

    const stopRecording = (auto = false) => {
        if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
        if (recognitionRef.current) recognitionRef.current.stop();
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
            mediaRecorderRef.current.stop();
        }
        setRecordingState('idle');
        
        // Salva a coleta atual
        if (viewStudentId) {
            const student = students.find(s => s.id === viewStudentId);
            if (student) {
                const updatedTranscripts = [...student.transcripts];
                updatedTranscripts[currentStep] = transcript;
                updateStudent(viewStudentId, 'transcripts', updatedTranscripts);
            }
        }

        if (auto) alert(`Tempo esgotado (60s). Coleta da etapa ${currentStep + 1} salva.`);
        
        // Avança para a próxima etapa ou finaliza
        if (currentStep < 2) {
            setCurrentStep((currentStep + 1) as any);
        } else {
            setIsDiagnosisPending(true); // Ativa o botão de diagnóstico após a 3ª coleta
        }
    };

    const extractLevelFromReport = (report: string): FluencyLevel => {
        const lowerReport = report.toLowerCase();
        if (lowerReport.includes("leitor fluente")) return "Leitor Fluente";
        if (lowerReport.includes("leitor iniciante")) return "Leitor Iniciante";
        if (lowerReport.includes("nível 4")) return "Nível 4 (Palavras/Frases com hesitação)";
        if (lowerReport.includes("nível 3")) return "Nível 3 (Silabar)";
        if (lowerReport.includes("nível 2")) return "Nível 2 (Soletrar)";
        if (lowerReport.includes("nível 1")) return "Nível 1 (Não identifica sons)";
        return "Leitor Iniciante";
    };

    const generateDiagnosis = async () => {
        if (!viewStudentId) return;
        setRecordingState('analyzing');
        
        const student = students.find(s => s.id === viewStudentId);
        const fullText = student?.transcripts.join(". ") || "";
        
        try {
            const report = await analyzeReadingFluency(fullText, student?.name || "Aluno");
            const finalLevel = extractLevelFromReport(report);
            const wordsArr = fullText.trim().split(/\s+/).filter(Boolean);
            const wordsCount = wordsArr.length;
            
            setStudents(prev => prev.map(s => {
                if (s.id === viewStudentId) {
                    return {
                        ...s,
                        status: finalLevel,
                        scores: { ...(s.scores || {}), [currentEvaluationPeriod]: finalLevel },
                        report,
                        ppm: Math.round(wordsCount),
                        history: [{ date: new Date().toLocaleDateString(), ppm: Math.round(wordsCount), status: 'Realizado' }, ...s.history]
                    };
                }
                return s;
            }));
            
            setIsDiagnosisPending(false);
            setRecordingState('idle');
            setCurrentStep(0);
            setViewStudentId(null);
            alert("Diagnóstico CAED Gerado com Sucesso!");
        } catch (error) {
            console.error(error);
            setRecordingState('idle');
        }
    };

    // --- CÁLCULOS ---
    const filteredStudents = useMemo(() => students.filter(s => s.turma === currentClass), [students, currentClass]);
    const neeStudents = useMemo(() => filteredStudents.filter(s => s.nee), [filteredStudents]);

    const stats = useMemo(() => {
        const evalStudents = filteredStudents.filter(s => s.status !== "Não Avaliado");
        const weights: Record<string, number> = { 
            "Nível 1 (Não identifica sons)": 0, 
            "Nível 2 (Soletrar)": 1, 
            "Nível 3 (Silabar)": 2, 
            "Nível 4 (Palavras/Frases com hesitação)": 3, 
            "Leitor Iniciante": 4, 
            "Leitor Fluente": 5, 
            "Não Avaliado": 0
        };
        
        const totalWeight = evalStudents.reduce((acc, s) => acc + (weights[s.status] || 0), 0);
        const ifl = evalStudents.length ? totalWeight / evalStudents.length : 0;
        
        const bfCount = filteredStudents.filter(s => s.bf).length;
        const bfPerc = (bfCount / (filteredStudents.length || 1)) * 100;
        
        let vuln = "BAIXO ÍNDICE";
        if (bfPerc > 50) vuln = "ALTO ÍNDICE (CRÍTICO)";
        else if (bfPerc >= 25) vuln = "MÉDIO ÍNDICE";

        return { ifl, evaluated: evalStudents.length, total: filteredStudents.length, vuln };
    }, [filteredStudents]);

    // --- LÓGICA DE EVOLUÇÃO ---
    const levelHierarchy: Record<string, number> = {
        "Nível 1 (Não identifica sons)": 0,
        "Nível 2 (Soletrar)": 1,
        "Nível 3 (Silabar)": 2,
        "Nível 4 (Palavras/Frases com hesitação)": 3,
        "Leitor Iniciante": 4,
        "Leitor Fluente": 5,
        "Não Avaliado": -1
    };

    const getEvolution = (from: FluencyLevel | undefined, to: FluencyLevel | undefined) => {
        if (!from || !to || from === "Não Avaliado" || to === "Não Avaliado") return null;
        const diff = levelHierarchy[to] - levelHierarchy[from];
        
        if (diff >= 3) return { label: "Avanço Excepcional", badge: "bg-emerald-600 text-white", diff };
        if (diff === 2) return { label: "Avanço Expressivo", badge: "bg-emerald-400 text-white", diff };
        if (diff === 1) return { label: "Avanço Pontual", badge: "bg-blue-400 text-white", diff };
        if (diff === 0) return { label: "Manteve", badge: "bg-amber-400 text-amber-900", diff };
        return { label: "Regressão / Alerta", badge: "bg-rose-500 text-white", diff };
    };

    const evolutionStats = useMemo(() => {
        const stats = { excepcional: 0, expressivo: 0, pontual: 0, manteve: 0, regressao: 0, total: 0 };
        let critCount = 0;

        filteredStudents.forEach(s => {
            const periods = ["Entrada", "Simulado 1", "Simulado 2", "Saída"];
            const currIdx = periods.indexOf(currentEvaluationPeriod);
            if (currIdx > 0) {
                const prevPeriod = periods[currIdx - 1];
                const from = s.scores?.[prevPeriod];
                const to = s.scores?.[currentEvaluationPeriod];
                const ev = getEvolution(from, to);
                if (ev) {
                    stats.total++;
                    if (ev.label === "Avanço Excepcional") stats.excepcional++;
                    else if (ev.label === "Avanço Expressivo") stats.expressivo++;
                    else if (ev.label === "Avanço Pontual") stats.pontual++;
                    else if (ev.label === "Manteve") stats.manteve++;
                    else if (ev.label === "Regressão / Alerta") stats.regressao++;

                    if (ev.label === "Regressão / Alerta") critCount++;
                    else if (ev.label === "Manteve" && (to?.includes("Nível 1") || to?.includes("Nível 2"))) critCount++;
                }
            }
        });

        const avancoReal = stats.total > 0 ? ((stats.excepcional + stats.expressivo + stats.pontual) / stats.total) * 100 : 0;
        const critico = stats.total > 0 ? (critCount / stats.total) * 100 : 0;

        const chartData = [
            { name: 'Avanço Excepcional', value: stats.excepcional, color: '#059669' },
            { name: 'Avanço Expressivo', value: stats.expressivo, color: '#34d399' },
            { name: 'Avanço Pontual', value: stats.pontual, color: '#60a5fa' },
            { name: 'Manteve', value: stats.manteve, color: '#fbbf24' },
            { name: 'Regressão', value: stats.regressao, color: '#f43f5e' },
        ].filter(d => d.value > 0);

        return { avancoReal, critico, chartData, stats };
    }, [filteredStudents, currentEvaluationPeriod]);

    if (!user) return <div className="h-screen flex items-center justify-center">Carregando...</div>;

    return (
        <div className="min-h-screen bg-slate-50 font-sans p-4 md:p-6 flex flex-col gap-6 overflow-hidden">
            {isDeleteClassModalOpen && (
                <div className="fixed inset-0 bg-slate-900/60 z-[100] flex items-center justify-center p-4 backdrop-blur-sm" onClick={cancelDeleteClass}>
                    <div className="bg-white rounded-2xl p-8 max-w-md w-full shadow-2xl transform transition-all scale-100 border border-slate-100" onClick={(e) => e.stopPropagation()}>
                        <div className="flex flex-col gap-4 text-center">
                            <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-2">
                                <Trash2 className="w-8 h-8 text-red-600" />
                            </div>
                            <h3 className="text-xl font-black text-slate-800 uppercase tracking-tight">Excluir Turma?</h3>
                            <p className="text-slate-600 font-medium">Deseja realmente excluir a turma <span className="font-bold text-slate-900">"{classToDelete}"</span>?</p>
                            <p className="text-red-500 text-xs font-bold uppercase tracking-wide bg-red-50 p-3 rounded-lg border border-red-100">Esta ação apagará todos os alunos e diagnósticos vinculados a esta turma e não pode ser desfeita.</p>
                            <div className="flex gap-3 pt-4">
                                <button onClick={cancelDeleteClass} className="flex-1 px-4 py-3 rounded-xl bg-slate-100 text-slate-600 font-bold hover:bg-slate-200 uppercase text-xs">Cancelar</button>
                                <button onClick={confirmDeleteClass} className="flex-1 px-4 py-3 rounded-xl bg-red-600 text-white font-bold hover:bg-red-700 uppercase text-xs">Confirmar Exclusão</button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal Pedagógico CAEd */}
            <AnimatePresence>
                {isPedagogicModalOpen && (
                    <motion.div 
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
                    >
                        <motion.div 
                            initial={{ scale: 0.9, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.9, opacity: 0 }}
                            className="bg-white rounded-[2.5rem] shadow-2xl p-8 max-w-md w-full border-4 border-blue-600"
                        >
                            <div className="text-center">
                                <div className="mx-auto flex items-center justify-center h-20 w-20 rounded-full bg-blue-50 mb-6 border border-blue-100">
                                    <span className="text-4xl text-blue-600">🔍</span>
                                </div>
                                <h3 className="text-2xl font-black text-slate-800 mb-2 uppercase tracking-tight">Padrão Identificado!</h3>
                                <p className="text-slate-600 mb-8 font-medium">
                                    A IA detectou que o aluno está <span className="font-bold text-blue-600 uppercase">{identifiedPattern === "Soletrar" ? "Soletrando" : "Silabando"}</span>. 
                                    Deseja classificar este aluno diretamente conforme as diretrizes do CAEd?
                                </p>
                                
                                <div className="grid grid-cols-1 gap-4">
                                    <button 
                                        onClick={confirmLevel} 
                                        className="bg-blue-600 hover:bg-blue-700 shadow-lg shadow-blue-200 text-white font-black py-4 px-6 rounded-2xl transition-all uppercase text-xs tracking-widest"
                                    >
                                        Sim, Aplicar Classificação
                                    </button>
                                    <button 
                                        onClick={closePedagogicModal} 
                                        className="bg-slate-100 hover:bg-slate-200 text-slate-500 font-black py-3 px-6 rounded-2xl transition-all uppercase text-[10px] tracking-widest"
                                    >
                                        Não, continuar contagem normal
                                    </button>
                                </div>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
            {/* Cabeçalho Institucional */}
            <div className="bg-white text-slate-900 shadow-md mb-0 relative overflow-hidden rounded-3xl border border-slate-200">
                <div className="container mx-auto p-4 relative z-10">
                    <div className="flex justify-between items-center gap-4">
                        <div className="flex-shrink-0">
                            <img alt="Brasão Atibaia" 
                                 className="h-[85px] w-auto" 
                                 src="/brasao.png" /> 
                        </div>

                        <div className="flex-grow text-center flex flex-col justify-center">
                            <h1 className="text-lg md:text-xl font-black text-slate-800 leading-tight uppercase">PREFEITURA MUNICIPAL DE ATIBAIA</h1>
                            <h2 className="text-md md:text-lg font-bold text-slate-600 leading-tight uppercase">Secretaria Municipal de Educação</h2>
                            <p className="text-xs md:text-sm font-black text-blue-600 mt-1 tracking-tight uppercase">Dashboard de Intervenção Pedagógica — Ciclo Estratégico 2026</p>
                        </div>

                        <div className="flex-shrink-0">
                            <img alt="Logo Empresa" 
                                 className="h-[85px] w-auto" 
                                 src="/logo.png" /> 
                        </div>
                    </div>
                </div>
            </div>

            {/* Cabeçalho Dashboard Estilo Industrial */}
            <header className="bg-white shadow-sm rounded-3xl p-4 flex flex-col md:flex-row justify-between items-center gap-4 border border-slate-200">
                <div className="flex items-center gap-3">
                    <div className="bg-blue-600 p-2 rounded-xl text-white"><Building2 size={20}/></div>
                    <h1 className="font-black text-slate-800 uppercase tracking-tighter text-lg">{user.school}</h1>
                </div>

                {/* Seletor de Período de Avaliação */}
                <div className="flex items-center gap-2 bg-slate-100 p-1.5 rounded-2xl flex-shrink-0">
                    <span className="text-xs font-black text-slate-400 uppercase ml-2">Período:</span>
                    <select 
                        value={currentEvaluationPeriod} 
                        onChange={(e) => setCurrentEvaluationPeriod(e.target.value)} 
                        className="px-3 py-1.5 rounded-xl text-sm font-black bg-white text-blue-600 shadow-sm border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-400 cursor-pointer"
                        disabled={isDiagnosisPending} // Impede a troca durante a coleta/diagnóstico
                    >
                        <option value="Entrada">Entrada</option>
                        <option value="Simulado 1">Simulado 1</option>
                        <option value="Simulado 2">Simulado 2</option>
                        <option value="Saída">Saída</option>
                    </select>
                </div>

                {/* Gestão de Turmas (mantida) */}
                <div className="flex items-center gap-2 bg-slate-100 p-1.5 rounded-2xl">
                    {availableClasses.map(c => (
                        <div key={c} className={`flex items-center gap-1 px-3 py-1.5 rounded-xl transition-all ${currentClass === c ? 'bg-white shadow-sm border border-slate-200' : ''}`}>
                            <button onClick={() => !isDiagnosisPending && setCurrentClass(c)} className={`text-sm font-black ${currentClass === c ? 'text-blue-600' : 'text-slate-400'}`} disabled={isDiagnosisPending}>{c}</button>
                            {currentClass === c && (
                                <div className="flex items-center ml-1 border-l pl-1 gap-1">
                                    <button onClick={(e) => renameClass(e, c)} className="text-slate-400 hover:text-blue-500" disabled={isDiagnosisPending}><Edit2 size={12}/></button>
                                    <button onClick={(e) => deleteClass(e, c)} className="text-slate-400 hover:text-red-500" disabled={isDiagnosisPending}><Trash2 size={12}/></button>
                                </div>
                            )}
                        </div>
                    ))}
                    <button 
                        onClick={addClass} 
                        className="h-9 px-3 bg-white hover:bg-slate-50 text-slate-700 rounded-lg flex items-center gap-1 transition-colors text-xs font-bold uppercase tracking-wide border border-slate-200" 
                        title="Adicionar Nova Turma" 
                        disabled={isDiagnosisPending}
                    >
                        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" className="lucide lucide-circle-plus w-4 h-4 text-blue-600" aria-hidden="true">
                            <circle cx="12" cy="12" r="10"></circle>
                            <path d="M8 12h8"></path>
                            <path d="M12 8v8"></path>
                        </svg>
                        <span className="hidden sm:inline">Turma</span>
                    </button>
                </div>

                <div className="flex items-center gap-2">
                    <div className="flex flex-col items-end mr-2">
                        <span className="text-[10px] text-slate-400 font-black uppercase leading-none">Usuário Ativo</span>
                        <span className="text-xs font-black text-slate-700 uppercase">{user.name}</span>
                    </div>
                    <button 
                        onClick={onSignOut}
                        className="text-rose-500 hover:scale-110 transition-transform p-2 bg-rose-50 rounded-xl"
                        title="Sair do Sistema"
                    >
                        <LogOut size={20} strokeWidth={2.5} />
                    </button>
                </div>
            </header>

            {/* Seletor de Abas */}
            <div className="flex gap-4 mb-2 bg-slate-100/50 p-1 rounded-2xl w-fit border border-slate-200">
                <button 
                    onClick={() => setActiveTab("coleta")}
                    className={`flex items-center gap-2 px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all ${activeTab === "coleta" ? 'bg-white text-blue-600 shadow-sm border border-slate-200' : 'text-slate-400 hover:text-slate-600'}`}
                >
                    <Activity size={16} />
                    Coleta & Diagnóstico
                </button>
                <button 
                    onClick={() => setActiveTab("evolucao")}
                    className={`flex items-center gap-2 px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all ${activeTab === "evolucao" ? 'bg-white text-emerald-600 shadow-sm border border-slate-200' : 'text-slate-400 hover:text-slate-600'}`}
                >
                    <TrendingUp size={16} />
                    Evolução Estratégica
                </button>
            </div>

            {/* Layout Principal */}
            {activeTab === "coleta" ? (
                <>
                <main className="grid grid-cols-1 lg:grid-cols-12 gap-6 flex-grow min-h-0">
                
                {/* Lista de Alunos (5/12) */}
                <div className={`lg:col-span-5 flex flex-col gap-4 overflow-hidden transition-all ${isDiagnosisPending ? 'opacity-30 pointer-events-none grayscale' : ''}`}>
                    <div className="bg-white rounded-[2.5rem] shadow-xl border border-slate-200 overflow-hidden flex flex-col h-full">
                        <div className="p-6 bg-slate-50 border-b flex justify-between items-center flex-shrink-0">
                            <h2 className="text-xs font-black uppercase text-slate-500 tracking-[0.2em] flex items-center gap-3"><Users size={20} className="text-blue-500"/> Lista de Estudantes</h2>
                            <button onClick={addStudent} className="bg-blue-600 text-white px-6 py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest shadow-lg shadow-blue-200 hover:bg-blue-700 transition-all" disabled={isDiagnosisPending}>+ Novo Aluno</button>
                        </div>
                        <div className="overflow-y-auto flex-1 custom-scrollbar">
                            <table className="w-full text-left">
                                <thead className="bg-white sticky top-0 border-b z-20">
                                    <tr className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
                                        <th className="p-6">Estudante / Identificação</th>
                                        <th className="p-6 text-center">Inclusão</th>
                                        <th className="p-6 text-center">Nível</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-50">
                                    {filteredStudents.map(s => (
                                        <tr 
                                          key={s.id} 
                                          onClick={() => setViewStudentId(s.id)} 
                                          className={`transition-all cursor-pointer border-l-4 ${viewStudentId === s.id ? 'bg-blue-50/50 border-blue-600' : 'hover:bg-slate-50 border-transparent'}`}
                                        >
                                            <td className="p-6">
                                                <div className="flex flex-col gap-1.5" onClick={(e) => e.stopPropagation()}>
                                                  <input 
                                                    className={`font-black uppercase text-xs bg-transparent border-none p-0 focus:ring-0 w-full outline-none transition-colors ${viewStudentId === s.id ? 'text-blue-600' : 'text-slate-800'}`} 
                                                    value={s.name} 
                                                    onChange={(e) => updateStudent(s.id, 'name', e.target.value.toUpperCase())}
                                                  />
                                                    <div className="flex items-center gap-2">
                                                      <span className="text-[9px] font-black text-slate-300">RA</span>
                                                      <input 
                                                        className="text-[10px] font-bold text-slate-400 bg-transparent border-none p-0 focus:ring-0 w-full outline-none" 
                                                        placeholder="00000-0"
                                                        value={s.ra} 
                                                        onChange={(e) => updateStudent(s.id, 'ra', e.target.value)}
                                                      />
                                                      {s.audioUrls?.[currentStep] && (
                                                        <div className="flex items-center gap-1 text-[9px] font-black text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full border border-blue-100 animate-in fade-in zoom-in duration-300">
                                                          <CloudUpload size={10} />
                                                          <span className="tracking-tighter">ÁUDIO</span>
                                                        </div>
                                                      )}
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="p-6">
                                                <div className="flex justify-center gap-2">
                                                    <button onClick={(e) => { e.stopPropagation(); updateStudent(s.id, 'nee', !s.nee); }} className={`px-3 py-1.5 rounded-xl text-[9px] font-black uppercase border transition-all ${s.nee ? 'bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-100' : 'bg-white text-slate-300 border-slate-200 hover:border-blue-200'}`}>NEE</button>
                                                    <button onClick={(e) => { e.stopPropagation(); updateStudent(s.id, 'bf', !s.bf); }} className={`px-3 py-1.5 rounded-xl text-[9px] font-black uppercase border transition-all ${s.bf ? 'bg-emerald-600 text-white border-emerald-600 shadow-md shadow-emerald-100' : 'bg-white text-slate-300 border-slate-200 hover:border-emerald-200'}`}>BF</button>
                                                </div>
                                            </td>
                                            <td className="p-6 text-center">
                                                {(currentEvaluationPeriod === "Entrada" || currentEvaluationPeriod === "Saída") ? (
                                                    <select
                                                        value={s.status}
                                                        onChange={(e) => updateStudent(s.id, 'status', e.target.value as FluencyLevel)}
                                                        onClick={(e) => e.stopPropagation()}
                                                        className="px-2 py-1 rounded-md text-[9px] font-black uppercase bg-white text-slate-700 border border-slate-200 focus:outline-none focus:ring-1 focus:ring-blue-400"
                                                    >
                                                        <option value="Nível 1 (Não identifica sons)">Nível 1</option>
                                                        <option value="Nível 2 (Soletrar)">Nível 2</option>
                                                        <option value="Nível 3 (Silabar)">Nível 3</option>
                                                        <option value="Nível 4 (Palavras/Frases com hesitação)">Nível 4</option>
                                                        <option value="Leitor Iniciante">Leitor Iniciante</option>
                                                        <option value="Leitor Fluente">Leitor Fluente</option>
                                                        <option value="Não Avaliado">Não Avaliado</option>
                                                    </select>
                                                ) : (
                                                    <span className={`text-[9px] font-black uppercase px-2.5 py-1.5 rounded-lg whitespace-nowrap ${
                                                      s.status === 'Não Avaliado' ? 'bg-slate-100 text-slate-400' : 
                                                      s.status === 'Leitor Fluente' ? 'bg-emerald-100 text-emerald-700' : 
                                                      'bg-blue-100 text-blue-600'
                                                    }`}>
                                                      {s.status}
                                                    </span>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                    {filteredStudents.length === 0 && (
                                      <tr>
                                        <td colSpan={3} className="p-20 text-center text-slate-400 font-bold uppercase text-[10px] tracking-widest italic opacity-40">
                                          Nenhum aluno registrado para esta turma
                                        </td>
                                      </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>

                {/* Painel de Coleta ou Lançamento Manual (7/12) */}
                <div className="lg:col-span-7 flex flex-col overflow-hidden">
                    {(currentEvaluationPeriod === "Entrada" || currentEvaluationPeriod === "Saída") ? (
                        // MENSAGEM PARA LANÇAMENTO MANUAL (Entrada/Saída)
                        <div className="bg-white rounded-[2.5rem] shadow-2xl p-10 h-full flex flex-col items-center justify-center text-center border-b-[12px] border-blue-600 border border-slate-100">
                            <div className="w-24 h-24 bg-blue-50 rounded-full flex items-center justify-center mb-6 border border-blue-100">
                                <Activity size={48} className="text-blue-600"/>
                            </div>
                            <h3 className="text-blue-600 font-black uppercase text-2xl mb-4 tracking-tight">Lançamento Manual Habilitado</h3>
                            <p className="text-slate-700 text-sm mb-8 max-w-md font-medium leading-relaxed">
                                Neste período (<span className="font-bold">{currentEvaluationPeriod}</span>), os resultados dos alunos são lançados manualmente com base na avaliação oficial do CAED.
                            </p>
                            <div className="bg-slate-50 p-6 rounded-3xl border border-slate-100 max-w-sm">
                                <p className="text-slate-500 text-[10px] font-black uppercase tracking-[0.2em]">Instrução Operacional</p>
                                <p className="text-slate-600 text-xs mt-2 font-bold leading-relaxed">
                                    Localize o estudante na tabela à esquerda e selecione o nível de fluência correspondente na coluna <span className="text-blue-600">"NÍVEL"</span>.
                                </p>
                            </div>
                        </div>
                    ) : (
                        // PAINEL DE COLETA DE ÁUDIO (Simulados) - Lógica existente
                        <div className="bg-slate-900 rounded-[3rem] shadow-2xl p-10 h-full flex flex-col border-b-[12px] border-blue-600 relative overflow-hidden">
                            <div className="absolute top-0 right-0 p-12 opacity-5 pointer-events-none"><Activity size={180} className="text-white animate-pulse"/></div>
                            
                            <div className="flex justify-between items-center mb-10 z-10">
                                <div className="flex gap-4">
                                    {["PALAVRAS", "PSEUDO", "TEXTO"].map((l, i) => (
                                        <div key={l} className={`px-6 py-3 rounded-2xl text-[11px] font-black tracking-widest transition-all shadow-lg ${currentStep === i ? 'bg-blue-600 text-white shadow-blue-500/20' : 'bg-slate-800 text-slate-600 shadow-black/20'}`}>
                                          {i+1}. {l}
                                        </div>
                                    ))}
                                </div>
                                <div className="flex items-center gap-8">
                                    <div className="text-right">
                                        <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">Status de Rede</p>
                                        <div className="flex items-center gap-2 justify-end">
                                          <div className={`w-2 h-2 rounded-full ${recordingState === 'recording' ? 'bg-emerald-500 animate-pulse' : 'bg-slate-700'}`}></div>
                                          <span className={`text-[10px] font-black uppercase ${recordingState === 'recording' ? 'text-emerald-500' : 'text-slate-600'}`}>
                                            {recordingState === 'recording' ? 'Ativo' : 'Pronto'}
                                          </span>
                                        </div>
                                    </div>
                                    <div className="h-12 w-px bg-slate-800"></div>
                                    <div className="text-right">
                                        <p className="text-[11px] font-black text-slate-500 uppercase tracking-widest mb-1">Cronômetro</p>
                                        <p className={`text-5xl font-mono font-black tabular-nums transition-colors ${timer >= 50 ? 'text-rose-500 animate-pulse' : 'text-white'}`}>
                                          {timer.toString().padStart(2, '0')}s <span className="text-slate-800 font-sans text-xs">/60s</span>
                                        </p>
                                    </div>
                                </div>
                            </div>

                            {/* Área de Transcrição */}
                            <div className="flex-1 bg-black/40 rounded-[2.5rem] p-10 border border-slate-800 mb-10 overflow-hidden relative group">
                                {!viewStudentId ? (
                                    <div className="h-full flex flex-col items-center justify-center text-slate-700 gap-6">
                                        <div className="w-24 h-24 bg-slate-800/50 rounded-full flex items-center justify-center border border-slate-800">
                                          <Users className="w-12 h-12 opacity-20"/>
                                        </div>
                                        <div className="text-center">
                                          <p className="font-black uppercase text-xs tracking-[0.4em] mb-2">Central de Coleta Inativa</p>
                                          <p className="text-[10px] font-bold text-slate-600 uppercase tracking-widest">Selecione um aluno na lista para iniciar a audiometria</p>
                                        </div>
                                    </div>
                                ) : recordingState === 'recording' ? (
                                    <div className="h-full flex flex-col items-center justify-center relative">
                                        <motion.div 
                                            initial={{ scale: 0.8, opacity: 0 }}
                                            animate={{ scale: 1, opacity: 1 }}
                                            className="text-center"
                                        >
                                            <p className="text-[10px] font-black text-slate-500 uppercase tracking-[0.5em] mb-4">Tempo Restante</p>
                                            <p 
                                                className="text-[120px] font-mono font-black leading-none tabular-nums"
                                                style={{ color: `hsl(${120 - (timer * 2)}, 100%, 50%)` }}
                                            >
                                                {60 - timer}
                                            </p>
                                            <div className="flex gap-1.5 justify-center mt-8">
                                                {[...Array(12)].map((_, i) => (
                                                    <motion.div 
                                                        key={i} 
                                                        animate={{ height: [10, 40, 20, 50, 15] }}
                                                        transition={{ repeat: Infinity, duration: 1.2, delay: i * 0.1 }}
                                                        className="w-1.5 rounded-full"
                                                        style={{ backgroundColor: `hsl(${120 - (timer * 2)}, 100%, 50%)` }}
                                                    />
                                                ))}
                                            </div>
                                        </motion.div>
                                    </div>
                                ) : (
                                    <div className="h-full flex flex-col">
                                        <div className="flex-1 overflow-y-auto custom-scrollbar pr-4">
                                          <p className="text-emerald-400 font-mono text-2xl leading-relaxed font-medium tracking-tight">
                                            {transcript || <span className="text-slate-800 font-sans uppercase font-black text-sm tracking-widest">O sinal de áudio aparecerá aqui...</span>}
                                          </p>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Controles de Coleta */}
                            <div className="grid grid-cols-3 gap-10 items-center bg-black/20 p-8 rounded-[2.5rem] border border-slate-800/50">
                                <div className="text-center">
                                    <p className="text-[11px] font-black text-slate-600 uppercase tracking-widest mb-3">Vocabulário Detectado</p>
                                    <div className="flex items-baseline justify-center gap-3">
                                      <span className="text-5xl font-black text-white tabular-nums tracking-tighter">
                                        {new Set(transcript.toLowerCase().split(/\s+/).filter(x => x.length > 2)).size}
                                      </span>
                                      <span className="text-slate-600 text-[10px] font-bold uppercase tracking-widest">Léxico</span>
                                    </div>
                                </div>
                                
                                <div className="flex justify-center">
                                    <button 
                                        onClick={recordingState === 'recording' ? () => stopRecording() : startRecording} 
                                        disabled={!viewStudentId || isDiagnosisPending || recordingState === 'analyzing'}
                                        className={`group relative w-28 h-28 rounded-full flex items-center justify-center transition-all shadow-2xl active:scale-90 disabled:opacity-10 disabled:grayscale ${
                                          recordingState === 'recording' ? 'bg-rose-500 shadow-rose-500/30' : 'bg-blue-600 shadow-blue-500/30 hover:bg-blue-500'
                                        }`}
                                    >
                                        <div className="absolute inset-0 bg-white/10 rounded-full scale-0 group-hover:scale-110 transition-transform duration-500"></div>
                                        {recordingState === 'recording' ? <Square className="text-white w-12 h-12 fill-current"/> : <Mic className="text-white w-12 h-12"/>}
                                    </button>
                                </div>

                                <div className="flex flex-col items-stretch h-full">
                                    <button 
                                        onClick={generateDiagnosis} 
                                        disabled={!isDiagnosisPending || recordingState === 'analyzing'}
                                        className={`flex-1 rounded-[2rem] font-black uppercase tracking-[0.2em] text-[11px] flex items-center justify-center gap-4 transition-all ${
                                          isDiagnosisPending ? 'bg-emerald-500 text-slate-900 shadow-2xl shadow-emerald-500/30 animate-pulse' : 'bg-slate-800 text-slate-700'
                                        }`}
                                    >
                                        {recordingState === 'analyzing' ? (
                                          <Activity className="animate-spin" size={22}/>
                                        ) : (
                                          <>
                                            <Zap size={22} className={isDiagnosisPending ? 'fill-current' : ''}/>
                                            <span>Gerar Diagnóstico</span>
                                          </>
                                        )}
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </main>

                <footer className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-6 flex-shrink-0 min-h-0">
                    <div className="lg:col-span-8 flex flex-col md:flex-row gap-6">
                        <div className="bg-white p-6 rounded-[2rem] shadow-lg border border-slate-200 flex items-center gap-6 group hover:shadow-xl transition-all h-fit">
                            <div className="bg-blue-50 p-5 rounded-3xl text-blue-600 border border-blue-100 group-hover:scale-110 transition-transform"><BarChart3 size={30}/></div>
                            <div>
                                <p className="text-[11px] font-black text-slate-400 uppercase tracking-widest mb-1.5">IFL Consolidado</p>
                                <p className="text-4xl font-black text-slate-800 tracking-tighter">{stats.ifl.toFixed(1)}</p>
                            </div>
                        </div>
                        <div className="bg-white p-6 rounded-[2rem] shadow-lg border border-slate-200 flex items-center gap-6 group hover:shadow-xl transition-all h-fit">
                            <div className="bg-emerald-50 p-5 rounded-3xl text-emerald-600 border border-emerald-100 group-hover:scale-110 transition-transform"><Users size={30}/></div>
                            <div>
                                <p className="text-[11px] font-black text-slate-400 uppercase tracking-widest mb-1.5">Meta Alcançada</p>
                                <div className="flex items-baseline gap-2">
                                    <p className="text-4xl font-black text-slate-800 tracking-tighter">{stats.evaluated}</p>
                                    <span className="text-slate-400 text-xs font-bold uppercase tracking-widest">/ {stats.total} Alunos</span>
                                </div>
                            </div>
                        </div>
                        <div className={`p-6 rounded-[2rem] shadow-lg border flex items-center gap-6 group hover:shadow-xl transition-all transition-colors h-fit ${
                          stats.vuln.includes('CRÍTICO') ? 'bg-rose-50 border-rose-100 text-rose-700' : 'bg-blue-50 border-blue-100 text-blue-700'
                        }`}>
                            <div className="bg-white/50 p-5 rounded-3xl border border-current/10 "><ShieldAlert size={30}/></div>
                            <div>
                                <p className="text-[11px] font-black uppercase tracking-widest mb-1.5 opacity-70 italic">Socioeconômico</p>
                                <p className="text-[12px] font-black uppercase leading-tight tracking-tight">{stats.vuln}</p>
                            </div>
                        </div>
                    </div>

                    <div className="lg:col-span-4 bg-white p-7 rounded-[2rem] shadow-lg border border-slate-200 flex flex-col h-full">
                        <h3 className="text-[11px] font-black uppercase text-rose-600 tracking-[0.3em] flex items-center gap-3 mb-5">
                          <AlertCircle size={18}/> Alunos Prioritários (NEE)
                        </h3>
                        <div className="flex flex-wrap gap-3 overflow-y-auto max-h-[120px] custom-scrollbar">
                            {neeStudents.map(s => (
                                <div key={s.id} onClick={() => setViewStudentId(s.id)} className="px-4 py-2 border-2 border-rose-500 rounded-2xl bg-rose-50 text-[11px] font-black text-rose-700 uppercase tracking-tighter cursor-pointer hover:bg-rose-100 hover:scale-105 transition-all shadow-md">
                                    {s.name}
                                </div>
                            ))}
                            {neeStudents.length === 0 && (
                              <div className="w-full text-center py-8 border-2 border-dashed border-slate-100 rounded-[2rem]">
                                <p className="text-[11px] font-bold text-slate-300 italic tracking-[0.3em] uppercase">Monitor Ativo - 0 Registros</p>
                              </div>
                            )}
                        </div>
                    </div>
                </footer>
                </>
            ) : (
                <main className="flex flex-col gap-6 flex-grow min-h-0 overflow-y-auto custom-scrollbar pr-2 pb-10">
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                        <div className="bg-white p-6 rounded-[2rem] shadow-lg border border-slate-200 border-b-[8px] border-emerald-500">
                            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Avanço Real</p>
                            <p className="text-4xl font-black text-emerald-600 tracking-tighter">{evolutionStats.avancoReal.toFixed(1)}%</p>
                            <p className="text-[10px] font-bold text-slate-500 mt-2 uppercase tracking-tight">Evolução positiva consolidada</p>
                        </div>
                        <div className="bg-white p-6 rounded-[2rem] shadow-lg border border-slate-200 border-b-[8px] border-rose-500">
                            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">% Crítico</p>
                            <p className="text-4xl font-black text-rose-600 tracking-tighter">{evolutionStats.critico.toFixed(1)}%</p>
                            <p className="text-[10px] font-bold text-slate-500 mt-2 uppercase tracking-tight">Estagnação ou Regressão</p>
                        </div>
                        <div className="bg-white p-6 rounded-[2rem] shadow-lg border border-slate-200 border-b-[8px] border-blue-500">
                            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Total Avaliado</p>
                            <p className="text-4xl font-black text-blue-600 tracking-tighter">{evolutionStats.stats.total}</p>
                            <p className="text-[10px] font-bold text-slate-500 mt-2 uppercase tracking-tight">Alunos com comparativo</p>
                        </div>
                        <div className="bg-white p-6 rounded-[2rem] shadow-lg border border-slate-200 border-b-[8px] border-amber-500">
                            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">IFL Atual</p>
                            <p className="text-4xl font-black text-amber-600 tracking-tighter">{stats.ifl.toFixed(1)}</p>
                            <p className="text-[10px] font-bold text-slate-500 mt-2 uppercase tracking-tight">Índice de Fluência Leitora</p>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                        <div className="lg:col-span-8 flex flex-col gap-4">
                            <div className="bg-white rounded-[2.5rem] shadow-xl border border-slate-200 overflow-hidden">
                                <div className="p-6 bg-slate-50 border-b">
                                    <h2 className="text-xs font-black uppercase text-slate-500 tracking-[0.2em] flex items-center gap-3">
                                        <TrendingUp size={20} className="text-emerald-500"/> Mapa de Evolução Estratégica
                                    </h2>
                                </div>
                                <div className="overflow-x-auto">
                                    <table className="w-full text-left">
                                        <thead>
                                            <tr className="bg-slate-50 text-slate-600 text-[10px] uppercase tracking-widest border-b">
                                                <th className="p-4 font-black">Estudante</th>
                                                <th className="p-4 font-black text-center bg-blue-50/50">CAED Entrada</th>
                                                <th className="p-4 font-black text-center">Simulado 1</th>
                                                <th className="p-4 font-black text-center bg-emerald-50/30">Evolução A</th>
                                                <th className="p-4 font-black text-center">Simulado 2</th>
                                                <th className="p-4 font-black text-center bg-emerald-50/30">Evolução B</th>
                                                <th className="p-4 font-black text-center bg-blue-50/50">CAED Saída</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {filteredStudents.map(s => {
                                                const evA = getEvolution(s.scores?.["Entrada"], s.scores?.["Simulado 1"]);
                                                const evB = getEvolution(s.scores?.["Simulado 1"], s.scores?.["Simulado 2"]);
                                                
                                                return (
                                                    <tr key={s.id} className="hover:bg-slate-50 transition-colors">
                                                        <td className="p-4">
                                                            <p className="text-xs font-black text-slate-900 uppercase tracking-tight">{s.name}</p>
                                                            <p className="text-dotted text-[9px] font-bold text-slate-400 leading-none mt-1">RA {s.ra}</p>
                                                        </td>
                                                        <td className="p-4 bg-blue-50/20">
                                                            <select 
                                                                value={s.scores?.["Entrada"] || "Não Avaliado"}
                                                                onChange={(e) => {
                                                                    const val = e.target.value as FluencyLevel;
                                                                    setStudents(prev => prev.map(item => {
                                                                        if (item.id === s.id) {
                                                                            return {
                                                                                ...item,
                                                                                scores: { ...(item.scores || {}), "Entrada": val },
                                                                                status: currentEvaluationPeriod === "Entrada" ? val : item.status
                                                                            };
                                                                        }
                                                                        return item;
                                                                    }));
                                                                }}
                                                                className="w-full text-[9px] font-black uppercase bg-white border border-slate-200 rounded-lg p-1.5 focus:ring-2 focus:ring-blue-400 cursor-pointer outline-none shadow-sm"
                                                            >
                                                                <option value="Não Avaliado">Não Avaliado</option>
                                                                {Object.keys(levelHierarchy).filter(k => k !== "Não Avaliado" && k !== "-1").map(l => (
                                                                    <option key={l} value={l}>{l.split(' (')[0]}</option>
                                                                ))}
                                                            </select>
                                                        </td>
                                                        <td className="p-4 text-center">
                                                            <span className="text-[10px] font-black text-slate-600 uppercase bg-white px-2 py-1 rounded shadow-sm border border-slate-100">{s.scores?.["Simulado 1"] ? s.scores["Simulado 1"].split(' (')[0] : "-"}</span>
                                                        </td>
                                                        <td className="p-4 text-center">
                                                            {evA ? (
                                                                <span className={`px-3 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-tighter whitespace-nowrap shadow-sm ${evA.badge}`}>
                                                                    {evA.label}
                                                                </span>
                                                            ) : <span className="text-slate-300 font-bold">-</span>}
                                                        </td>
                                                        <td className="p-4 text-center">
                                                            <span className="text-[10px] font-black text-slate-600 uppercase bg-white px-2 py-1 rounded shadow-sm border border-slate-100">{s.scores?.["Simulado 2"] ? s.scores["Simulado 2"].split(' (')[0] : "-"}</span>
                                                        </td>
                                                        <td className="p-4 text-center">
                                                            {evB ? (
                                                                <span className={`px-3 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-tighter whitespace-nowrap shadow-sm ${evB.badge}`}>
                                                                    {evB.label}
                                                                </span>
                                                            ) : <span className="text-slate-300 font-bold">-</span>}
                                                        </td>
                                                        <td className="p-4 bg-blue-50/20 text-center">
                                                            <select 
                                                                value={s.scores?.["Saída"] || "Não Avaliado"}
                                                                onChange={(e) => {
                                                                    const val = e.target.value as FluencyLevel;
                                                                    setStudents(prev => prev.map(item => {
                                                                        if (item.id === s.id) {
                                                                            return {
                                                                                ...item,
                                                                                scores: { ...(item.scores || {}), "Saída": val },
                                                                                status: currentEvaluationPeriod === "Saída" ? val : item.status
                                                                            };
                                                                        }
                                                                        return item;
                                                                    }));
                                                                }}
                                                                className="w-full text-[9px] font-black uppercase bg-white border border-slate-200 rounded-lg p-1.5 focus:ring-2 focus:ring-blue-400 cursor-pointer outline-none shadow-sm"
                                                            >
                                                                <option value="Não Avaliado">Não Avaliado</option>
                                                                {Object.keys(levelHierarchy).filter(k => k !== "Não Avaliado" && k !== "-1").map(l => (
                                                                    <option key={l} value={l}>{l.split(' (')[0]}</option>
                                                                ))}
                                                            </select>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </div>

                        <div className="lg:col-span-4 flex flex-col gap-6">
                            <div className="bg-white p-8 rounded-[2.5rem] shadow-xl border border-slate-200 flex flex-col h-full min-h-[500px]">
                                <h3 className="text-xs font-black uppercase text-slate-500 tracking-[0.2em] mb-6">Distribuição de Evolução</h3>
                                <div className="flex-1 min-h-[300px]">
                                    <ResponsiveContainer width="100%" height="100%">
                                        <PieChart>
                                            <Pie
                                                data={evolutionStats.chartData}
                                                cx="50%"
                                                cy="50%"
                                                innerRadius={70}
                                                outerRadius={90}
                                                paddingAngle={5}
                                                dataKey="value"
                                            >
                                                {evolutionStats.chartData.map((entry, index) => (
                                                    <Cell key={`cell-${index}`} fill={entry.color} />
                                                ))}
                                                <Label 
                                                    value={`${evolutionStats.avancoReal.toFixed(0)}%`} 
                                                    position="center" 
                                                    className="font-black text-2xl fill-slate-800"
                                                />
                                            </Pie>
                                            <Tooltip />
                                        </PieChart>
                                    </ResponsiveContainer>
                                </div>
                                <div className="space-y-3 mt-6">
                                    {evolutionStats.chartData.map((entry) => (
                                        <div key={entry.name} className="flex justify-between items-center bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                                            <div className="flex items-center gap-3">
                                                <div className="w-3 h-3 rounded-full" style={{ backgroundColor: entry.color }}></div>
                                                <span className="text-[10px] font-black text-slate-600 uppercase">{entry.name}</span>
                                            </div>
                                            <span className="text-sm font-black text-slate-800">{entry.value}</span>
                                        </div>
                                    ))}
                                </div>
                                <div className="mt-8 pt-8 border-t-2 border-dashed border-slate-100 text-center">
                                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Déficit Reduzido</p>
                                    <p className="text-4xl font-black text-blue-600 tracking-tighter">
                                        {evolutionStats.stats.total > 0 ? (
                                            ((evolutionStats.stats.excepcional + evolutionStats.stats.expressivo) / evolutionStats.stats.total * 100).toFixed(1)
                                        ) : "0.0"}%
                                    </p>
                                    <p className="text-[9px] font-bold text-slate-400 uppercase mt-2">Impacto Estratégico Acumulado</p>
                                </div>
                            </div>
                        </div>
                    </div>
                </main>
            )}
            
            <footer className="mt-12 py-8 border-t border-slate-200 bg-slate-50/50 backdrop-blur-sm">
              <div className="container mx-auto px-4 md:px-6 grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-6 items-center">
                
                <div className="flex items-center justify-center md:justify-start">
                  <div className="bg-white p-2 rounded-lg shadow-sm border border-slate-200 transition-transform hover:scale-105">
                    <img alt="Altbit Logo" 
                         className="h-10 md:h-12 w-auto object-contain" 
                         src="/logoaltbit.jpeg" /> </div>
                </div>

                <div className="text-center">
                  <p className="text-xs tracking-wide text-slate-500 leading-relaxed mx-auto">
                    <span className="font-bold text-slate-700 whitespace-nowrap uppercase">
                      PIPA Voice AI: Tecnologia a serviço da equidade e da redução de desigualdades na alfabetização.
                    </span>
                    <span className="block mt-1 font-light text-slate-500">
                      Desenvolvido por <strong className="text-slate-800">HENRIQUE MORAIS</strong> © 2026 - vPlus
                    </span>
                  </p>
                </div>

                <div className="flex items-center justify-center md:justify-end">
                  <img alt="HCC Logo" 
                       className="h-10 w-auto opacity-90 hover:opacity-100 transition-opacity drop-shadow-[0_0_6px_rgba(59,130,246,0.3)]" 
                       src="data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTQwIiBoZWlnaHQ9IjUwIiB2aWV3Qm94PSIwIDAgMTQwIDUwIiB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciPjx0ZXh0IHg9IjUwJSIgeT0iNTQlIiBkb21pbmFudC1iYXNlbGluZT0ibWlkZGxlIiB0ZXh0LWFuY2hvcj0ibWlkZGxlIiBmb250LWZhbWlseT0ic2Fucy1zZXJpZiIgZm9udC13ZWlnaHQ9IjkwMCIgZm9udC1zaXplPSI0MCIgZmlsbD0iIzBmMTcyYSIgbGV0dGVyLXNwYWNpbmc9Ii0yIj5oY2M8L3RleHQ+PHJlY3QgeD0iNSIgeT0iMjYiIHdpZHRoPSIxMzAiIGhlaWdodD0iNCIgZmlsbD0iIzNiODJmNiIgb3BhY2l0eT0iMC44IiAvPjwvc3ZnPg==" />
                </div>
                
              </div>
            </footer>

            <AnimatePresence>
                {isAddingClass && (
                    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
                        <motion.div 
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            onClick={() => setIsAddingClass(false)}
                            className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
                        />
                        <motion.div 
                            initial={{ scale: 0.95, opacity: 0, y: 20 }}
                            animate={{ scale: 1, opacity: 1, y: 0 }}
                            exit={{ scale: 0.95, opacity: 0, y: 20 }}
                            className="relative bg-white w-full max-w-md rounded-[2.5rem] p-8 shadow-2xl border border-slate-100"
                        >
                            <h2 className="text-xl font-black text-slate-800 mb-2 uppercase tracking-tight flex items-center gap-3">
                                <PlusCircle className="text-blue-600" size={24} />
                                Nova Turma
                            </h2>
                            <p className="text-sm font-medium text-slate-500 mb-6 font-sans">Identifique o agrupamento escolar para organizar os registros de fluência.</p>
                            
                            <div className="space-y-4">
                                <div>
                                    <label className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 ml-4 mb-2 block">Nome da Turma</label>
                                    <input 
                                        autoFocus
                                        type="text" 
                                        value={newClassName}
                                        onChange={(e) => setNewClassName(e.target.value)}
                                        placeholder="Ex: 5º Ano C"
                                        className="w-full bg-slate-50 border-2 border-slate-100 focus:border-blue-500 rounded-3xl px-6 py-4 outline-none text-slate-800 font-bold transition-all placeholder:text-slate-300"
                                        onKeyDown={(e) => e.key === 'Enter' && confirmAddClass()}
                                    />
                                </div>
                                
                                <div className="flex gap-3 pt-2">
                                    <button 
                                        onClick={() => setIsAddingClass(false)}
                                        className="flex-1 px-4 py-4 rounded-3xl font-black uppercase text-[11px] tracking-widest text-slate-400 hover:bg-slate-50 transition-colors"
                                    >
                                        Cancelar
                                    </button>
                                    <button 
                                        onClick={confirmAddClass}
                                        disabled={!newClassName.trim()}
                                        className="flex-[2] bg-blue-600 shadow-lg shadow-blue-200 text-white px-4 py-4 rounded-3xl font-black uppercase text-[11px] tracking-widest hover:bg-blue-700 disabled:opacity-50 disabled:grayscale transition-all"
                                    >
                                        Confirmar Turma
                                    </button>
                                </div>
                            </div>
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </div>
    );
};

export default SchoolCollector;
