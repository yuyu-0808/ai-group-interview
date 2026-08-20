"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { buildReportHtml } from "@/lib/reportHtml";

type Message = {
  id: string;
  speaker: string;
  text: string;
  isUser: boolean;
  avatarBg: string;
};

type EvaluationReport = {
  score: number;
  role_tag: string;
  dimensions: { logic: number; leadership: number; teamwork: number; business_sense: number };
  advantages: { point: string; evidence: string }[];
  disadvantages: { point: string; evidence: string; better_answer_demo?: string }[];
  actionable_advice: string;
  // 新增：结构化失分标签 + 典型问题（短板诊断数据来源，旧网关可能缺省）
  loss_tags?: { label: string; dimension: string }[];
  typical_issues?: { dimension: string; quote: string; note?: string }[];
};

// 维度中文名映射（专项训练 UI 展示用）
const DIM_LABELS: Record<string, string> = {
  logic: "逻辑思维",
  leadership: "领导力",
  teamwork: "团队协作",
  business_sense: "商业敏感度",
};

// AI 队友回复前的模拟思考延迟（毫秒）：模拟真实群面节奏，给用户留出思考时间
const AI_REPLY_DELAY_MS = 5000;

// 岗位配置：每个岗位一套真题 + 盲盒出题 prompt
// 群面多智能体 / BEI 评估逻辑本身岗位无关，只有「题库」和「出题 prompt」跟岗位绑定
type Position = {
  id: string;
  label: string;        // 中文岗位名
  titleEn: string;      // 英文标题（用于页面 Header）
  questions: { label: string; value: string }[];
  blindBoxPrompt: string; // AI 盲盒出题 system prompt
};

const POSITIONS: Position[] = [
  {
    id: "pm",
    label: "AI 产品经理",
    titleEn: "AI Product Manager",
    blindBoxPrompt: "你是一位顶级 AI 产品总监。请针对应届生出一道全新的群面讨论题。明确业务冲突，80-130字，直接输出文本，不要废话。",
    questions: [
      {
        label: "🔥 经典：电商 Z 世代 AI 购物助手 MVP 设计",
        value: "【AI 落地方案设计】某电商平台拟上线一款针对 Z 世代的 AI 购物助手，请讨论其核心切入场景、MVP 阶段功能优先级，并制定上线后的核心衡量指标。"
      },
      {
        label: "💼 商业化：B 端大模型知识库定价与 Token 核算",
        value: "【B 端 AI 商业化】某 SFA（销售自动化）企业拟上线大模型智能助手，面临调用成本高与客户付费意愿不明的矛盾。请讨论企业级 Token 计费模式、定价策略以及如何衡量 ROI。"
      },
      {
        label: "💬 社交：打破社交冰点的 AI Agent 社交产品",
        value: "【AI 社交产品】为解决年轻人“想社交但不想暴露朋友圈”的矛盾，拟做一款“由个人 Agent 协助社交”的 App。请讨论核心机制设计、隐私保护边界以及冷启动策略。"
      },
      {
        label: "🚗 智能座舱：车载 AI 语音助手个性化与容错",
        value: "【出海与智能化】某车企准备拓展海外年轻群体的智能座舱业务，拟设计基于多模态大模型的车载 AI 伙伴，请讨论核心功能优先级、可能存在的 Badcase 及风险避坑策略。"
      }
    ]
  },
  {
    id: "backend",
    label: "后端工程师",
    titleEn: "Backend Engineer",
    blindBoxPrompt: "你是一位顶级后端架构师。请针对应届生出一道全新的群面讨论题。明确技术取舍或架构冲突，80-130字，直接输出文本，不要废话。",
    questions: [
      {
        label: "⚡ 高并发：秒杀系统架构设计",
        value: "【高并发系统设计】某电商平台双11秒杀活动，峰值 QPS 达 10 万，请讨论系统架构设计思路、库存扣减一致性方案，以及如何防止超卖。"
      },
      {
        label: "🗄️ 分布式：缓存一致性难题",
        value: "【分布式系统】某业务引入 Redis 缓存后出现缓存与数据库数据不一致的问题，请讨论缓存更新策略、失效机制，以及如何在高并发下保证最终一致性。"
      },
      {
        label: "🔧 微服务：拆分与服务治理",
        value: "【架构演进】某单体应用面临性能瓶颈与团队协作困难，拟进行微服务拆分，请讨论拆分边界划分原则、服务间通信方案，以及引入微服务带来的新挑战与应对。"
      },
      {
        label: "📊 存储：分库分表方案",
        value: "【数据存储】某业务单表数据量已达数亿行，查询性能急剧下降，请讨论分库分表方案设计、分片键选择，以及跨分片查询的解决方案。"
      }
    ]
  },
  {
    id: "data",
    label: "数据分析师",
    titleEn: "Data Analyst",
    blindBoxPrompt: "你是一位顶级数据分析专家。请针对应届生出一道全新的群面讨论题。明确业务问题与分析冲突，80-130字，直接输出文本，不要废话。",
    questions: [
      {
        label: "📉 归因：用户留存率下降分析",
        value: "【增长分析】某 App 近一个月次日留存率从 40% 跌至 30%，请讨论归因分析框架、可能的影响因素，以及如何设计实验验证你的假设。"
      },
      {
        label: "🧭 体系：搭建北极星指标体系",
        value: "【指标体系】某内容社区拟搭建北极星指标体系，请讨论北极星指标的选择标准、如何拆解为过程指标，以及指标口径的统一问题。"
      },
      {
        label: "🧪 实验：AB 测试设计",
        value: "【实验设计】某电商平台拟上线新首页推荐算法，请讨论 AB 测试的实验设计、样本量与分层策略，以及如何避免辛普森悖论等统计陷阱。"
      },
      {
        label: "📦 波动：GMV 下滑归因",
        value: "【业务诊断】某电商平台 Q2 GMV 环比下滑 15%，请讨论如何搭建归因框架、从流量/转化/客单价维度拆解，并定位核心问题。"
      }
    ]
  },
  {
    id: "marketing",
    label: "市场运营",
    titleEn: "Marketing & Operations",
    blindBoxPrompt: "你是一位顶级市场运营总监。请针对应届生出一道全新的群面讨论题。明确业务冲突与资源约束，80-130字，直接输出文本，不要废话。",
    questions: [
      {
        label: "🚀 冷启动：新品从 0 到 1 增长",
        value: "【增长策略】某新产品即将上线，预算有限，请讨论冷启动阶段的增长策略、种子用户获取方式，以及如何设计拉新裂变机制。"
      },
      {
        label: "⚖️ 取舍：拉新 vs 留存资源分配",
        value: "【运营策略】某产品增长放缓，运营预算有限，请讨论在拉新与留存之间的资源分配原则、如何衡量两者的 ROI，以及优先级排序。"
      },
      {
        label: "💬 私域：流量运营方案",
        value: "【私域运营】某品牌拟构建私域流量池，请讨论私域用户的分层运营策略、内容与活动设计，以及如何平衡私域与公域的投入。"
      },
      {
        label: "🎯 投放：预算有限下的渠道策略",
        value: "【渠道投放】某产品月预算仅 50 万，请讨论渠道选择与投放策略、如何建立投放效果评估体系，以及多渠道间的资源协同。"
      }
    ]
  }
];


export default function Home() {
  const [isDarkMode, setIsDarkMode] = useState(false);

  // 动态主题配色字典
  const theme = {
    bgRoot: isDarkMode ? "bg-[#080B12] text-slate-100" : "bg-[#F4F7FB] text-slate-800",
    glowTop: isDarkMode ? "bg-indigo-900/20" : "bg-blue-300/30",
    glowBottom: isDarkMode ? "bg-purple-900/10" : "bg-indigo-300/20",
    header: isDarkMode ? "border-white/5 bg-white/[0.02]" : "border-slate-200/60 bg-white/70 shadow-sm",
    titleText: isDarkMode ? "from-white to-slate-400" : "from-slate-800 to-slate-500",
    
    timerText: isDarkMode ? "text-amber-400 drop-shadow-[0_0_8px_rgba(251,191,36,0.5)] border-white/10 bg-white/5" : "text-amber-600 font-bold border-amber-200 bg-amber-50 shadow-sm",
    btnPauseOn: isDarkMode ? "bg-emerald-500/20 text-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.2)]" : "bg-emerald-100 text-emerald-700 border-emerald-300 shadow-sm",
    btnPauseOff: isDarkMode ? "text-slate-400 hover:bg-white/10 hover:text-white" : "text-slate-500 hover:bg-slate-100 hover:text-slate-800 border-transparent",
    
    sidebar: isDarkMode ? "border-white/5 bg-white/[0.01]" : "border-slate-200/60 bg-white/40 shadow-[1px_0_10px_rgba(0,0,0,0.02)]",
    cardActive: isDarkMode ? "border-white/20 bg-white/10 shadow-[0_0_20px_rgba(255,255,255,0.05)] scale-[1.02]" : "border-indigo-200 bg-white shadow-[0_4px_15px_rgba(99,102,241,0.08)] scale-[1.02]",
    cardInactive: isDarkMode ? "bg-white/[0.02] border-white/5 hover:bg-white/5" : "bg-white/60 border-slate-200/50 hover:bg-white/90",
    cardTextMain: isDarkMode ? "text-white" : "text-slate-800",
    cardTextSub: isDarkMode ? "text-slate-400" : "text-slate-500",
    avatarBg: isDarkMode ? "bg-white/10 text-white" : "bg-slate-100 text-slate-700 border border-slate-200",
    
    topicPanel: isDarkMode ? "border-white/5 bg-white/[0.01]" : "border-slate-200/50 bg-white/60 shadow-sm",
    topicTitle: isDarkMode ? "text-indigo-400" : "text-indigo-600",
    topicSelect: isDarkMode ? "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 focus:border-indigo-500/50" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 focus:border-indigo-400 shadow-sm",
    topicText: isDarkMode ? "border-white/5 bg-black/20 text-slate-200" : "border-slate-200/60 bg-slate-50 text-slate-700 shadow-inner",
    
    btnAction: isDarkMode ? "bg-white/5 border-white/10 text-slate-300 hover:bg-white/10" : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50 shadow-sm",
    aiBubble: isDarkMode ? "bg-white/5 border-white/10 text-slate-200" : "bg-white border-slate-200/60 text-slate-700 shadow-sm",
    
    inputPanel: isDarkMode ? "border-white/5 bg-white/[0.02]" : "border-slate-200/60 bg-white/70 shadow-[0_-4px_20px_rgba(0,0,0,0.02)]",
    inputBoxWrapper: isDarkMode ? "border-white/10 bg-black/40 focus-within:border-indigo-500/50 focus-within:ring-indigo-500/20" : "border-slate-200 bg-white shadow-inner focus-within:border-indigo-400 focus-within:ring-indigo-400/20",
    inputArea: isDarkMode ? "text-slate-100 placeholder:text-slate-600" : "text-slate-800 placeholder:text-slate-400",
    
    modalContainer: isDarkMode ? "border-white/10 bg-[#0B0F19] shadow-[0_0_40px_rgba(0,0,0,0.5)]" : "border-slate-200 bg-white shadow-[0_10px_40px_rgba(0,0,0,0.1)]",
    modalTextMain: isDarkMode ? "text-white" : "text-slate-900",
    modalTextSub: isDarkMode ? "text-slate-400" : "text-slate-500",
    modalInput: isDarkMode ? "border-white/10 bg-white/5 text-slate-200 focus:bg-white/10" : "border-slate-200 bg-slate-50 text-slate-800 focus:bg-white focus:border-indigo-400 shadow-inner",
    
    reportScoreBox: isDarkMode ? "from-indigo-900/40 to-purple-900/40 border-indigo-500/20" : "from-indigo-50 to-purple-50 border-indigo-200 shadow-sm",
    reportScoreVal: isDarkMode ? "text-white" : "text-indigo-900",
    reportTag: isDarkMode ? "bg-indigo-500/20 text-indigo-300 border-indigo-500/30 shadow-[0_0_15px_rgba(99,102,241,0.2)]" : "bg-indigo-100 text-indigo-700 border-indigo-300 shadow-sm",
    dimBox: isDarkMode ? "border-white/5 bg-white/[0.02]" : "border-slate-200/60 bg-slate-50 shadow-sm",
    dimText: isDarkMode ? "text-slate-400" : "text-slate-500",
    advBox: isDarkMode ? "bg-emerald-500/5 border-emerald-500/10" : "bg-emerald-50 border-emerald-200/60",
    advList: isDarkMode ? "border-emerald-500/30 text-emerald-300 text-slate-400" : "border-emerald-300 text-emerald-700 text-slate-600",
    disBox: isDarkMode ? "bg-rose-500/5 border-rose-500/10" : "bg-rose-50 border-rose-200/60",
    disList: isDarkMode ? "border-rose-500/30 text-rose-300 text-slate-400" : "border-rose-300 text-rose-700 text-slate-600",
    coachBox: isDarkMode ? "from-indigo-500/10 to-purple-500/5 border-indigo-500/20 text-indigo-200" : "from-indigo-100 to-purple-50 border-indigo-200 text-indigo-800 shadow-sm",
    adviceBox: isDarkMode ? "bg-indigo-500/5 border-indigo-500/20 text-slate-300" : "bg-indigo-50 border-indigo-200/60 text-slate-700",
    
    scrollThumb: isDarkMode ? "rgba(255, 255, 255, 0.15)" : "rgba(0, 0, 0, 0.15)",
    scrollThumbHover: isDarkMode ? "rgba(255, 255, 255, 0.25)" : "rgba(0, 0, 0, 0.25)",
  };

  // 当前选中岗位（默认 AI 产品经理）
  const [selectedPositionId, setSelectedPositionId] = useState("pm");
  const [customPositionName, setCustomPositionName] = useState("");
  // 自定义岗位：用户输入名字，动态生成一个临时岗位对象
  const selectedPosition: Position = selectedPositionId === "custom"
    ? {
        id: "custom",
        label: customPositionName.trim() || "自定义岗位",
        titleEn: "AI Group Interview",
        questions: [],
        blindBoxPrompt: `你是一位顶级${customPositionName.trim() || "专业"}面试官。请针对应届生出一道全新的群面讨论题。明确业务冲突，80-130字，直接输出文本，不要废话。`,
      }
    : (POSITIONS.find((p) => p.id === selectedPositionId) || POSITIONS[0]);

  const [currentQuestion, setCurrentQuestion] = useState(POSITIONS[0].questions[0]?.value || "");
  
  const [isStarted, setIsStarted] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);

  // 面试记录持久化到 localStorage：生成报告失败后刷新页面也不会丢记录
  useEffect(() => {
    const savedMessages = localStorage.getItem('ai_interview_messages');
    const savedQuestion = localStorage.getItem('ai_interview_question');
    const savedPosition = localStorage.getItem('ai_interview_position');
    if (savedMessages) {
      try { setMessages(JSON.parse(savedMessages)); } catch {}
    }
    if (savedQuestion) setCurrentQuestion(savedQuestion);
    if (savedPosition) {
      setSelectedPositionId(savedPosition);
      // 自定义岗位没有预设题，恢复时清空题目，避免残留产品经理的默认题
      if (savedPosition === "custom") setCurrentQuestion("");
    }
  }, []);

  // 专项补差模式进入：解析 URL 参数（/?mode=targeted&target=leadership），自动出定向题
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const m = params.get('mode');
    const target = params.get('target');
    if (m !== 'targeted' || !target) return;
    setMode('targeted');
    setTargetDimension(target);
    // 用 sessionStorage 缓存题目，刷新时不重复出题（省 token）
    const cacheKey = `targeted_q_${target}`;
    const cached = sessionStorage.getItem(cacheKey);
    if (cached) {
      setCurrentQuestion(cached);
      return;
    }
    (async () => {
      try {
        const res = await fetch('/api/interview', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'generate_targeted_question', targetDimension: target }),
        });
        const data = await res.json();
        if (res.ok && data.question) {
          setCurrentQuestion(data.question);
          sessionStorage.setItem(cacheKey, data.question);
        }
      } catch {}
    })();
  }, []);

  useEffect(() => {
    localStorage.setItem('ai_interview_position', selectedPositionId);
  }, [selectedPositionId]);

  useEffect(() => {
    if (messages.length > 0) {
      localStorage.setItem('ai_interview_messages', JSON.stringify(messages));
    }
  }, [messages]);

  useEffect(() => {
    localStorage.setItem('ai_interview_question', currentQuestion);
  }, [currentQuestion]);
  
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [activeSpeaker, setActiveSpeaker] = useState<string | null>(null);
  // 语音输入相关状态
  const [isRecording, setIsRecording] = useState(false);
  
  const [timeLeft, setTimeLeft] = useState(900);
  const [isPaused, setIsPaused] = useState(false);
  
  const [report, setReport] = useState<EvaluationReport | null>(null);
  const [showReportModal, setShowReportModal] = useState(false);
  
  // 核心新增：控制报告弹窗内的 Tab 切换（诊断结果 vs 原始记录）
  const [reportTab, setReportTab] = useState<'report' | 'history'>('report');

  // 专项补差训练：训练模式 + 目标短板维度 + 本场开始时间戳
  const [mode, setMode] = useState<'standard' | 'targeted'>('standard');
  const [targetDimension, setTargetDimension] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);

  const [showCustomModal, setShowCustomModal] = useState(false);
  const [customInputText, setCustomInputText] = useState("");
  const [generatingQ, setGeneratingQ] = useState(false);
  const [showJdModal, setShowJdModal] = useState(false);
  const [jdInputText, setJdInputText] = useState("");
  const [generatingJdQ, setGeneratingJdQ] = useState(false);

  const chatEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  // MediaRecorder 录音流：点麦克风 → 录一段 → POST /api/asr → 后端调腾讯云一句话识别
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<BlobPart[]>([]);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (!isStarted || timeLeft <= 0 || isPaused) return; 
    const timer = setInterval(() => setTimeLeft((prev) => prev - 1), 1000);
    return () => clearInterval(timer);
  }, [isStarted, timeLeft, isPaused]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading, isStarted]);

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  };

  // 调整输入框高度（语音输入后 textarea 不会触发 onChange，需手动调）
  const adjustTextareaHeight = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
  };

  // 语音输入：MediaRecorder 录一段，POST /api/asr 让后端调腾讯云一句话识别
  const toggleVoiceInput = async () => {
    if (isRecording) {
      // 正在录音 → 停止（onstop 回调里会 POST 识别）
      mediaRecorderRef.current?.stop();
      return;
    }

    // 选择浏览器支持的音频 MIME（Chrome/Edge/Firefox → webm/opus；Safari → mp4）
    const pickMime = (): string => {
      if (typeof MediaRecorder === 'undefined') return '';
      const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
      for (const t of candidates) {
        if (MediaRecorder.isTypeSupported(t)) return t;
      }
      return '';
    };

    let mimeType = '';
    try {
      mimeType = pickMime();
      if (!mimeType) {
        alert('当前浏览器不支持 MediaRecorder 录音，请使用 Chrome / Edge / Firefox 桌面版。');
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mr = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = mr;
      audioChunksRef.current = [];

      mr.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      mr.onstop = async () => {
        // 释放麦克风
        streamRef.current?.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        setIsRecording(false);

        const chunks = audioChunksRef.current;
        if (chunks.length === 0) return;

        const blob = new Blob(chunks, { type: mimeType });
        // 体积限制：≤3MB / ≤60秒（腾讯云一句话识别上限）
        if (blob.size > 3 * 1024 * 1024) {
          alert('录音过长（>3MB），请控制在一分钟以内');
          return;
        }

        // 告诉后端音频格式：webm/opus → ogg-opus；mp4 → m4a
        const ext = mimeType.includes('mp4') ? 'm4a' : 'webm';
        const format = mimeType.includes('mp4') ? 'm4a' : 'ogg-opus';

        const form = new FormData();
        form.append('audio', blob, 'audio.' + ext);
        form.append('format', format);

        setLoading(true);
        try {
          const res = await fetch('/api/asr', { method: 'POST', body: form });
          const data = await res.json();
          if (res.ok && data.text) {
            setInput((prev) => (prev ? prev.trimEnd() + ' ' + data.text : data.text));
            adjustTextareaHeight();
          } else if (data.code === 'NOT_CONFIGURED') {
            alert(data.error || '腾讯云 ASR 密钥未配置');
          } else {
            alert('语音识别失败：' + (data.error || '未知错误'));
          }
        } catch (err: any) {
          alert('网络异常：' + (err?.message || '无法连接到后端'));
        } finally {
          setLoading(false);
        }
      };

      mr.start();
      setIsRecording(true);
    } catch (err: any) {
      setIsRecording(false);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      mediaRecorderRef.current = null;
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        alert('麦克风权限被拒绝，请在浏览器设置中允许麦克风访问。');
      } else if (err?.name === 'NotFoundError') {
        alert('未检测到麦克风设备。');
      } else {
        alert('无法启动录音：' + (err?.message || err?.name || '未知错误'));
      }
    }
  };

  const startInterview = () => {
    setIsStarted(true);
    setStartedAt(Date.now());
    setMessages([{
      id: Date.now().toString(), speaker: "张哲 (Leader)",
      text: "大家好，看大家都准备好了！针对这次给出的题目，建议大家先花 2 分钟进行破题，明确整体目标定位和核心用户，再往下梳理核心方案，大家怎么看？",
      isUser: false, avatarBg: "bg-gradient-to-br from-blue-500 to-cyan-400"
    }]);
  };

  const resetDiscussion = (newQ: string) => {
    setCurrentQuestion(newQ);
    setStartedAt(Date.now());
    if (isStarted) {
      setTimeLeft(900);
      setIsPaused(false);
      setMessages([{
        id: Date.now().toString(), speaker: "张哲 (Leader)",
        text: "大家好！我们已经拿到新的讨论题，为了更高效地得出最终的团队结论，建议我们先花 2 分钟统一对核心场景的理解，之后再进行具体设计，大家赞同吗？",
        isUser: false, avatarBg: "bg-gradient-to-br from-blue-500 to-cyan-400"
      }]);
    }
  };

  // 切换岗位：联动标题/角色/题库
  const handlePositionChange = (posId: string) => {
    setSelectedPositionId(posId);
    if (posId === "custom") {
      // 切到自定义：清空题目，引导用户用盲盒或贴 JD 出题
      resetDiscussion("");
      return;
    }
    const pos = POSITIONS.find((p) => p.id === posId);
    if (pos && pos.questions.length > 0) {
      resetDiscussion(pos.questions[0].value);
    }
  };

  const handleAiGenerateQuestion = async () => {
    if (generatingQ) return;
    setGeneratingQ(true);
    try {
      const res = await fetch("/api/interview", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "generate_question", prompt: selectedPosition.blindBoxPrompt }),
      });
      const data = await res.json();
      if (res.ok && data.question) {
        resetDiscussion(data.question);
      } else {
        alert(`❌ AI 出题失败: ${data.error || '请求异常，请检查网络或 API Key'}`);
      }
    } catch (err: any) { 
      alert(`网络异常: ${err.message || '无法连接到后端服务器'}`); 
    } finally { setGeneratingQ(false); }
  };

  const handleApplyCustomQuestion = () => {
    if (!customInputText.trim()) return;
    resetDiscussion(customInputText.trim());
    setShowCustomModal(false);
    setCustomInputText("");
  };

  const handleGenerateFromJd = async () => {
    if (!jdInputText.trim() || generatingJdQ) return;
    setGeneratingJdQ(true);
    try {
      const res = await fetch("/api/interview", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "generate_from_jd", jdText: jdInputText.trim() }),
      });
      const data = await res.json();
      if (res.ok && data.question) {
        resetDiscussion(data.question); setShowJdModal(false); setJdInputText("");
      } else {
        alert(`❌ JD 解析出题失败: ${data.error || '请求异常'}`);
      }
    } catch (err: any) { 
      alert(`网络异常: ${err.message || '无法连接到后端'}`); 
    } finally { setGeneratingJdQ(false); }
  };

  const handleSend = async () => {
    if (!isStarted || !input.trim() || loading) return;
    const userMsg: Message = {
      id: Date.now().toString(), speaker: "候选人 (你)", text: input.trim(),
      isUser: true, avatarBg: "bg-gradient-to-br from-indigo-500 to-purple-600",
    };
    const updatedMessages = [...messages, userMsg];
    setMessages(updatedMessages); setInput(""); setLoading(true); setActiveSpeaker("user");

    if (textareaRef.current) textareaRef.current.style.height = "auto";

    try {
      const historyForApi = updatedMessages.map((m) => ({
        role: m.isUser ? "user" : "assistant", content: `${m.speaker}: ${m.text}`,
      }));
      const res = await fetch("/api/interview", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "next_speaker", currentQuestion, history: historyForApi, targetDimension: mode === 'targeted' ? targetDimension : null }),
      });
      const data = await res.json();
      
      if (res.ok) {
        const bgMap: Record<string, string> = {
          timer: "bg-gradient-to-br from-blue-500 to-cyan-400",
          challenger: "bg-gradient-to-br from-rose-500 to-orange-400",
          peacemaker: "bg-gradient-to-br from-amber-400 to-orange-500",
        };
        const aiMsg: Message = {
          id: (Date.now() + 1).toString(), speaker: data.speakerName, text: data.text,
          isUser: false, avatarBg: bgMap[data.speakerId] || "bg-indigo-500",
        };
        setActiveSpeaker(data.speakerId);
        // 模拟真实面试：AI 队友回复前停顿至少 5 秒，给用户留出思考时间
        await new Promise((r) => setTimeout(r, AI_REPLY_DELAY_MS));
        setMessages((prev) => [...prev, aiMsg]);
      } else {
        alert(`❌ AI 队友接话失败:\n\n错误信息：${data.error?.message || data.error || '请检查代理平台余额或模型配置'}`);
      }
    } catch (err: any) { 
      alert(`❌ 发送异常:\n\n无法连接到服务器，原因：${err.message}`); 
    } finally {
      setLoading(false); setTimeout(() => setActiveSpeaker(null), 1500);
    }
  };

  // 保存单场训练记录到 SQLite（供短板诊断与成长看板使用）
  const saveRecord = async (report: EvaluationReport) => {
    try {
      const record = {
        session_id: `sess_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        position_id: selectedPosition.id,
        position_label: selectedPosition.label,
        question: currentQuestion,
        mode,
        target_dimension: mode === 'targeted' ? targetDimension : null,
        started_at: startedAt ? new Date(startedAt).toISOString() : new Date().toISOString(),
        duration_seconds: Math.max(0, 900 - timeLeft),
        total_score: report.score,
        role_tag: report.role_tag,
        dimensions: report.dimensions,
        loss_tags: report.loss_tags || [],
        typical_issues: report.typical_issues || [],
        actionable_advice: report.actionable_advice || '',
        advantages: report.advantages || [],
        disadvantages: report.disadvantages || [],
        transcript: messages.map((m) => ({ speaker: m.speaker, text: m.text, isUser: m.isUser })),
      };
      await fetch('/api/growth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'save_record', record }),
      });
    } catch (err) {
      console.warn('保存训练记录失败:', err);
    }
  };

  // 下载 HTML 格式评估报告（自包含，可离线打开/打印/分享）
  const downloadReportHtml = () => {
    if (!report) return;
    const html = buildReportHtml(report, messages, selectedPosition.label, mode, targetDimension);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `AI群面评估报告_${new Date().toISOString().slice(0, 10)}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleFinish = async () => {
    setLoading(true);
    try {
      const historyForApi = messages.map((m) => ({
        role: m.isUser ? "user" : "assistant", content: `${m.speaker}: ${m.text}`,
      }));
      const res = await fetch("/api/interview", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "evaluate", history: historyForApi }),
      });
      const data = await res.json();
      if (res.ok) { 
        setReport(data); 
        setReportTab('report'); // 每次新生成报告时，默认重置到报告页签
        setShowReportModal(true);
        saveRecord(data); // 入库（异步，失败不影响报告展示）
      } else {
        alert(`❌ 生成报告失败: ${data.error?.message || data.error || '请检查大模型是否支持 JSON Mode'}`);
      }
    } catch (err: any) { 
      alert(`❌ 生成报告网络异常: ${err.message}`); 
    } finally { setLoading(false); }
  };

  return (
    <>
      <style dangerouslySetInnerHTML={{__html: `
        ::-webkit-scrollbar { width: 6px; height: 6px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: ${theme.scrollThumb}; border-radius: 10px; transition: background 0.3s; }
        ::-webkit-scrollbar-thumb:hover { background: ${theme.scrollThumbHover}; }
      `}} />

      {/* Root Container */}
      <div className={`relative flex h-screen w-screen flex-col font-sans overflow-hidden transition-colors duration-700 ease-in-out ${theme.bgRoot}`}>
        
        {/* 高级环境光晕 Ambient Glow */}
        <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none transition-opacity duration-700">
          <div className={`absolute -top-[40%] -left-[20%] w-[80%] h-[80%] rounded-full blur-[120px] transition-colors duration-700 ${theme.glowTop}`} />
          <div className={`absolute bottom-[10%] -right-[10%] w-[50%] h-[50%] rounded-full blur-[100px] transition-colors duration-700 ${theme.glowBottom}`} />
        </div>

        {/* Header */}
        <header className={`relative z-10 flex h-16 items-center justify-between border-b px-6 backdrop-blur-xl transition-all duration-500 ${theme.header}`}>
          <div className="flex items-center gap-4">
            <div className="relative flex h-4 w-4 items-center justify-center">
              {isStarted && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-50"></span>}
              <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${isStarted ? 'bg-emerald-500 shadow-[0_0_10px_#10b981]' : 'bg-slate-400'}`}></span>
            </div>
            <h1 className={`font-semibold tracking-wide text-sm md:text-base bg-gradient-to-r bg-clip-text text-transparent transition-all duration-500 ${theme.titleText}`}>
              {selectedPosition.titleEn} Assessment
            </h1>
          </div>
          
          <div className="flex items-center gap-4">
            
            {/* 成长看板入口 */}
            <Link href="/dashboard" className={`flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-all ${
              isDarkMode ? "border-white/10 text-slate-300 hover:bg-white/10" : "border-slate-200 text-slate-600 hover:bg-slate-50 shadow-sm"
            }`}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
              成长看板
            </Link>

            {/* 日月切换按钮 */}
            <button
              onClick={() => setIsDarkMode(!isDarkMode)}
              className={`relative flex h-9 w-9 items-center justify-center rounded-xl border transition-all duration-300 ease-in-out active:scale-90 ${
                isDarkMode 
                  ? "border-white/10 bg-white/10 text-amber-300 hover:bg-white/20 hover:shadow-[0_0_15px_rgba(251,191,36,0.2)]" 
                  : "border-slate-200 bg-white text-indigo-500 hover:bg-slate-50 shadow-sm hover:shadow-md"
              }`}
            >
              <div className={`absolute transition-all duration-500 ${isDarkMode ? 'rotate-0 opacity-100 scale-100' : '-rotate-90 opacity-0 scale-50'}`}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M12 3a9 9 0 1 0 9 9c0-.46-.04-.92-.1-1.36a5.389 5.389 0 0 1-4.4 2.26 5.403 5.403 0 0 1-3.14-9.8c-.44-.06-.9-.1-1.36-.1z"/></svg>
              </div>
              <div className={`absolute transition-all duration-500 ${!isDarkMode ? 'rotate-0 opacity-100 scale-100' : 'rotate-90 opacity-0 scale-50'}`}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>
              </div>
            </button>

            {/* 根据是否开始显示不同操作组 */}
            {!isStarted ? (
              <button onClick={startInterview} className="group relative rounded-xl bg-indigo-600 px-6 py-2 text-sm font-bold text-white transition-all hover:bg-indigo-500 active:scale-95 shadow-[0_0_20px_rgba(99,102,241,0.4)] animate-pulse hover:animate-none">
                🚀 开始正式群面
              </button>
            ) : (
              <>
                <div className={`flex items-center gap-2 rounded-xl p-1 border backdrop-blur-sm transition-all duration-500 ${theme.timerText}`}>
                  <div className="px-3 py-1 font-mono text-sm tracking-wide">
                    {formatTime(timeLeft)}
                  </div>
                  <button
                    onClick={() => setIsPaused(!isPaused)}
                    className={`rounded-lg px-3 py-1 text-xs font-medium border transition-all duration-300 ${isPaused ? theme.btnPauseOn : theme.btnPauseOff}`}
                  >
                    {isPaused ? "▶ 恢复" : "⏸ 暂停"}
                  </button>
                </div>
                <button onClick={handleFinish} disabled={loading} className="group relative rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white transition-all hover:bg-indigo-500 active:scale-95 disabled:opacity-50 shadow-md">
                  <span className="relative">{loading ? "Diagnosing..." : "生成评估报告"}</span>
                </button>
              </>
            )}
          </div>
        </header>

        {/* Main Body */}
        <div className="relative z-10 flex flex-1 overflow-hidden">
          
          {/* Sidebar */}
          <div className={`w-72 flex-shrink-0 border-r p-4 flex flex-col gap-3 overflow-y-auto backdrop-blur-sm transition-all duration-500 ${theme.sidebar}`}>
            <div className={`mb-2 px-2 text-[11px] font-bold tracking-widest uppercase ${theme.cardTextSub}`}>Participants</div>
            {[
              { id: "timer", name: "张哲", role: "Leader / 控场" },
              { id: "challenger", name: "李锐", role: "Challenger / 挑战" },
              { id: "peacemaker", name: "王萌", role: "Peacemaker / 整合" },
              { id: "user", name: "你 (Candidate)", role: selectedPosition.label },
            ].map((item) => {
              const isActive = activeSpeaker === item.id;
              return (
                <div key={item.id} className={`relative flex items-center gap-4 rounded-2xl border p-3 transition-all duration-300 ${isActive ? theme.cardActive : theme.cardInactive}`}>
                  {isActive && <div className="absolute inset-0 rounded-2xl ring-1 ring-indigo-400/30 animate-pulse pointer-events-none" />}
                  <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-bold shadow-md transition-colors ${item.id === 'user' ? 'bg-gradient-to-br from-indigo-500 to-purple-600 text-white' : theme.avatarBg}`}>
                    {item.name[0]}
                  </div>
                  <div className="flex flex-col">
                    <span className={`text-sm font-semibold transition-colors ${isActive ? (isDarkMode?'text-white':'text-indigo-700') : theme.cardTextMain}`}>{item.name}</span>
                    <span className={`text-[11px] mt-0.5 transition-colors ${theme.cardTextSub}`}>{item.role}</span>
                  </div>
                  {isActive && (
                    <span className="absolute right-4 flex h-2 w-2">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-indigo-400 opacity-75"></span>
                      <span className="relative inline-flex h-2 w-2 rounded-full bg-indigo-500"></span>
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {/* Chat Area */}
          <div className="flex flex-1 flex-col relative">
            <div className={`border-b p-5 backdrop-blur-md transition-all duration-500 ${theme.topicPanel}`}>
              {/* 目标岗位选择 */}
              <div className="flex flex-wrap items-center gap-3 mb-3">
                <span className={`text-xs font-bold uppercase tracking-widest flex items-center gap-2 ${theme.topicTitle}`}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>
                  目标岗位
                </span>
                <select value={selectedPositionId} onChange={(e) => handlePositionChange(e.target.value)} className={`h-8 rounded-lg border px-3 text-xs outline-none transition-colors ${theme.topicSelect}`}>
                  {POSITIONS.map((p) => <option key={p.id} value={p.id} className={isDarkMode ? "bg-slate-900" : "bg-white"}>{p.label}</option>)}
                  <option value="custom" className={isDarkMode ? "bg-slate-900" : "bg-white"}>➕ 自定义岗位</option>
                </select>
                {selectedPositionId === "custom" && (
                  <input
                    value={customPositionName}
                    onChange={(e) => setCustomPositionName(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                    placeholder="输入岗位名（如：前端工程师）"
                    className={`h-8 rounded-lg border px-3 text-xs outline-none transition-colors w-48 ${theme.topicSelect}`}
                  />
                )}
              </div>

              {/* 题目选择 */}
              <div className="flex flex-wrap items-center justify-between gap-4 mb-3">
                <span className={`text-xs font-bold uppercase tracking-widest flex items-center gap-2 ${theme.topicTitle}`}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
                  Discussion Topic
                </span>
                <div className="flex items-center gap-2">
                  {selectedPosition.questions.length > 0 ? (
                    <select onChange={(e) => resetDiscussion(e.target.value)} className={`h-8 rounded-lg border px-3 text-xs outline-none transition-colors ${theme.topicSelect}`}>
                      {selectedPosition.questions.map((q, idx) => <option key={idx} value={q.value} className={isDarkMode ? "bg-slate-900" : "bg-white"}>{q.label}</option>)}
                    </select>
                  ) : (
                    <span className={`text-xs ${theme.modalTextSub}`}>自定义岗位：请用盲盒或贴 JD 出题</span>
                  )}
                  <button onClick={handleAiGenerateQuestion} disabled={generatingQ} className="h-8 rounded-lg bg-indigo-500/10 border border-indigo-500/20 px-3 text-xs font-medium text-indigo-500 hover:bg-indigo-500/20 transition-colors">
                    {generatingQ ? "🤖..." : "✨ AI 盲盒随机"}
                  </button>
                  <button onClick={() => setShowJdModal(true)} className="h-8 rounded-lg bg-amber-500/10 border border-amber-500/20 px-3 text-xs font-medium text-amber-500 hover:bg-amber-500/20 transition-colors">
                    📋 贴 JD 靶向出题
                  </button>
                  <button onClick={() => setShowCustomModal(true)} className={`h-8 rounded-lg border px-3 text-xs transition-colors ${theme.btnAction}`}>
                    ✏️ 现成真题
                  </button>
                </div>
              </div>
              {mode === 'targeted' && targetDimension && (
                <div className={`mb-3 flex flex-wrap items-center gap-2 rounded-xl border px-4 py-2.5 text-xs ${isDarkMode ? 'bg-indigo-500/10 border-indigo-500/30 text-indigo-300' : 'bg-indigo-50 border-indigo-200 text-indigo-700'}`}>
                  <span className="font-bold">⚡ 专项补差训练中</span>
                  <span>目标短板：{DIM_LABELS[targetDimension] || targetDimension}（AI 队友将针对该维度高强度施压）</span>
                </div>
              )}
              <div className={`rounded-xl border p-4 text-sm leading-relaxed transition-colors duration-500 ${theme.topicText}`}>
                {currentQuestion || "请选择题目，或使用「AI 盲盒随机」/「贴 JD 靶向出题」生成"}
              </div>
            </div>

            {/* 候场画面 vs 聊天画面 */}
            {!isStarted ? (
              <div className="flex-1 flex flex-col items-center justify-center opacity-80 animate-in fade-in zoom-in duration-500">
                <div className="text-5xl mb-6 opacity-80">🛋️</div>
                <h2 className={`text-2xl font-bold mb-3 transition-colors ${theme.modalTextMain}`}>候场室阅题中...</h2>
                <p className={`text-sm transition-colors ${theme.modalTextSub}`}>你可以先思考上方议题，准备好后点击右上角 <span className="font-bold text-indigo-500">“开始正式群面”</span> 启动计时。</p>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto p-6 space-y-6 scroll-smooth">
                {messages.map((m) => (
                  <div key={m.id} className={`flex flex-col ${m.isUser ? "items-end" : "items-start"}`}>
                    <div className="flex items-center gap-2 mb-1.5 px-1"><span className={`text-[11px] font-medium ${theme.cardTextSub}`}>{m.speaker}</span></div>
                    <div className={`max-w-2xl rounded-2xl px-5 py-3.5 text-[14px] leading-relaxed tracking-wide transition-colors duration-300 ${
                      m.isUser ? "bg-gradient-to-br from-indigo-500 to-purple-600 text-white rounded-br-sm shadow-[0_4px_15px_rgba(99,102,241,0.2)]" : `${theme.aiBubble} rounded-bl-sm backdrop-blur-md`
                    }`}>
                      {m.text}
                    </div>
                  </div>
                ))}
                {loading && (
                  <div className="flex items-center gap-3 px-2 py-4">
                    <div className="flex gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-indigo-500/50 animate-bounce [animation-delay:-0.3s]"></span>
                      <span className="h-2 w-2 rounded-full bg-indigo-500/50 animate-bounce [animation-delay:-0.15s]"></span>
                      <span className="h-2 w-2 rounded-full bg-indigo-500/50 animate-bounce"></span>
                    </div>
                    <span className={`text-xs font-medium tracking-wider ${theme.cardTextSub}`}>AI 队友正在思考中... 你可以趁机整理自己的思路</span>
                  </div>
                )}
                <div ref={chatEndRef} className="h-2" />
              </div>
            )}

            <div className={`border-t p-5 backdrop-blur-xl transition-all duration-500 ${theme.inputPanel}`}>
              <div className={`mx-auto max-w-4xl relative flex items-end gap-3 rounded-2xl border p-2 transition-all ${theme.inputBoxWrapper} ${!isStarted ? 'opacity-50 grayscale' : ''}`}>
                <button
                  onClick={toggleVoiceInput}
                  disabled={!isStarted || loading}
                  title={isRecording ? '点击停止录音' : '语音输入（点击开始录音，录完再点停止）'}
                  className={`mb-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-all active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed ${
                    isRecording
                      ? 'bg-rose-500 text-white shadow-[0_0_15px_rgba(244,63,94,0.5)] animate-pulse'
                      : 'bg-indigo-500/10 text-indigo-500 hover:bg-indigo-500/20'
                  }`}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                    <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                    <line x1="12" y1="19" x2="12" y2="23" />
                    <line x1="8" y1="23" x2="16" y2="23" />
                  </svg>
                </button>
                <textarea
                  ref={textareaRef} value={input}
                  disabled={!isStarted || loading}
                  onChange={(e) => { setInput(e.target.value); e.target.style.height = "auto"; e.target.style.height = `${Math.min(e.target.scrollHeight, 240)}px`; }}
                  placeholder={!isStarted ? "面试尚未开始，请先点击右上角开始..." : "Type your insights here... (Enter 发送, Shift+Enter 换行)"}
                  rows={2}
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); } }}
                  className={`flex-1 resize-y min-h-[44px] max-h-60 bg-transparent py-3 px-4 text-sm outline-none leading-relaxed custom-scrollbar transition-colors ${theme.inputArea} disabled:cursor-not-allowed`}
                />
                <button onClick={handleSend} disabled={!isStarted || loading || !input.trim()} className="mb-1 mr-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-[0_0_15px_rgba(99,102,241,0.3)] transition-all hover:bg-indigo-500 hover:scale-105 active:scale-95 disabled:opacity-30 disabled:hover:scale-100 disabled:shadow-none">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* MODALS */}
      {showCustomModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-md transition-opacity">
          <div className={`w-full max-w-lg rounded-3xl border p-8 transition-colors duration-500 ${theme.modalContainer}`}>
            <h3 className={`text-xl font-bold mb-2 tracking-wide ${theme.modalTextMain}`}>自定义实战真题</h3>
            <p className={`text-sm mb-6 ${theme.modalTextSub}`}>粘贴面经原题或任何你想挑战的业务场景。</p>
            <textarea
              value={customInputText} onChange={(e) => setCustomInputText(e.target.value)}
              placeholder="e.g. 某本地生活平台为了提升留存，拟上线..." rows={5}
              className={`w-full rounded-2xl border p-4 text-sm outline-none transition-colors mb-6 ${theme.modalInput}`}
            />
            <div className="flex justify-end gap-3">
              <button onClick={() => setShowCustomModal(false)} className={`rounded-xl px-5 py-2.5 text-sm font-medium transition-colors ${theme.modalTextSub} hover:${theme.modalTextMain}`}>取消</button>
              <button onClick={handleApplyCustomQuestion} className="rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-bold text-white hover:bg-indigo-500 transition-colors shadow-md">加载沙盘</button>
            </div>
          </div>
        </div>
      )}

      {showJdModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-md transition-opacity">
          <div className={`w-full max-w-lg rounded-3xl border border-amber-400/30 p-8 shadow-[0_0_50px_rgba(245,158,11,0.1)] transition-colors duration-500 ${isDarkMode ? 'bg-[#0B0F19]' : 'bg-white'}`}>
            <h3 className="text-xl font-bold text-amber-500 mb-2 tracking-wide">靶向岗位出题</h3>
            <p className={`text-sm mb-6 ${theme.modalTextSub}`}>粘贴真实 JD，让大模型反向拆解业务重点，定制专属高压题。</p>
            <textarea
              value={jdInputText} onChange={(e) => setJdInputText(e.target.value)}
              placeholder="岗位职责：1. 负责大模型商业化落地... 2. 对 ROI 负责..." rows={6}
              className={`w-full rounded-2xl border p-4 text-sm outline-none transition-colors mb-6 ${theme.modalInput}`}
            />
            <div className="flex justify-end gap-3">
              <button onClick={() => setShowJdModal(false)} className={`rounded-xl px-5 py-2.5 text-sm font-medium transition-colors ${theme.modalTextSub} hover:${theme.modalTextMain}`}>取消</button>
              <button onClick={handleGenerateFromJd} disabled={generatingJdQ || !jdInputText.trim()} className="rounded-xl bg-amber-500 px-6 py-2.5 text-sm font-bold text-white hover:bg-amber-400 disabled:opacity-50 transition-colors shadow-md">
                {generatingJdQ ? "AI 解析中..." : "生成靶向考题"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showReportModal && report && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-md transition-opacity">
          <div className={`w-full max-w-2xl rounded-3xl border p-8 flex flex-col max-h-[85vh] transition-colors duration-500 ${theme.modalContainer}`}>
            
            {/* 顶部 Header：分段控制器 + 关闭按钮 */}
            <div className={`flex items-center justify-between border-b pb-5 mb-6 shrink-0 ${isDarkMode ? 'border-white/10' : 'border-slate-200'}`}>
              
              {/* 核心新增：分段控制器 (Segmented Control) */}
              <div className={`flex p-1 rounded-xl border ${isDarkMode ? 'bg-black/20 border-white/10' : 'bg-slate-100 border-slate-200'}`}>
                <button
                  onClick={() => setReportTab('report')}
                  className={`px-5 py-1.5 rounded-lg text-sm font-bold transition-all duration-300 ${
                    reportTab === 'report' 
                      ? (isDarkMode ? 'bg-white/10 text-white shadow-sm' : 'bg-white text-indigo-600 shadow-sm') 
                      : (`${theme.modalTextSub} hover:text-indigo-400`)
                  }`}
                >
                  📊 诊断结果
                </button>
                <button
                  onClick={() => setReportTab('history')}
                  className={`px-5 py-1.5 rounded-lg text-sm font-bold transition-all duration-300 ${
                    reportTab === 'history' 
                      ? (isDarkMode ? 'bg-white/10 text-white shadow-sm' : 'bg-white text-indigo-600 shadow-sm') 
                      : (`${theme.modalTextSub} hover:text-indigo-400`)
                  }`}
                >
                  💬 对话回放
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button onClick={downloadReportHtml} className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-all ${isDarkMode ? 'border-white/10 text-indigo-300 hover:bg-white/10' : 'border-indigo-200 bg-indigo-50 text-indigo-600 hover:bg-indigo-100'}`}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                  下载报告
                </button>
                <button onClick={() => setShowReportModal(false)} className={`rounded-full p-2 transition-colors ${theme.modalTextSub} hover:${theme.modalTextMain} ${isDarkMode ? 'hover:bg-white/10' : 'hover:bg-slate-100'}`}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                </button>
              </div>
            </div>

            {/* 可滚动内容区：依据 reportTab 条件渲染 */}
            <div className="overflow-y-auto pr-2 custom-scrollbar">
              
              {/* === 页签 1：诊断结果 === */}
              {reportTab === 'report' ? (
                <>
                  <div className={`flex items-center justify-between rounded-2xl border p-6 mb-6 bg-gradient-to-r ${theme.reportScoreBox}`}>
                    <div>
                      <span className={`text-xs font-semibold uppercase tracking-widest ${isDarkMode ? 'text-indigo-300/70' : 'text-indigo-600/70'}`}>Overall Score</span>
                      <div className="mt-1 flex items-baseline gap-1">
                        <span className={`text-5xl font-black ${theme.reportScoreVal}`}>{report.score}</span>
                        <span className="text-sm font-bold text-indigo-500">/ 100</span>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className={`text-xs font-semibold uppercase tracking-widest ${isDarkMode ? 'text-indigo-300/70' : 'text-indigo-600/70'}`}>Role Anchor</span>
                      <div className={`mt-2 inline-flex items-center justify-center rounded-xl px-4 py-1.5 text-sm font-bold border transition-colors ${theme.reportTag}`}>
                        {report.role_tag}
                      </div>
                    </div>
                  </div>

                  {mode === 'targeted' && targetDimension && (
                    <div className={`mb-6 rounded-2xl border p-4 text-sm ${isDarkMode ? 'bg-indigo-500/10 border-indigo-500/30 text-indigo-200' : 'bg-indigo-50 border-indigo-200 text-indigo-800'}`}>
                      <div className="flex items-center gap-2 mb-2">
                        <div className="h-2 w-2 rounded-full bg-indigo-500" />
                        <span className="font-bold">专项补差复盘</span>
                      </div>
                      <p className="leading-relaxed">
                        本场专项目标「{DIM_LABELS[targetDimension] || targetDimension}」得分 <span className="font-bold text-lg">{(report.dimensions as any)[targetDimension] ?? '-'}</span> / 25。
                        {((report.dimensions as any)[targetDimension] ?? 0) >= 20
                          ? ' 这一维度本场发挥不错，短板有回升迹象，继续保持。'
                          : ' 这一维度仍是薄弱环节，建议继续针对它做定向补差训练。'}
                      </p>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-4 mb-8">
                    {[
                      { key: 'logic', label: "逻辑思考 Logic", score: report.dimensions.logic, color: "text-blue-500" },
                      { key: 'leadership', label: "领导力 Leadership", score: report.dimensions.leadership, color: "text-rose-500" },
                      { key: 'teamwork', label: "团队协作 Teamwork", score: report.dimensions.teamwork, color: "text-amber-500" },
                      { key: 'business_sense', label: "商业嗅觉 Business", score: report.dimensions.business_sense, color: "text-emerald-500" },
                    ].map((dim, i) => {
                      const isTarget = mode === 'targeted' && targetDimension === dim.key;
                      return (
                        <div key={i} className={`rounded-2xl border p-4 flex justify-between items-center transition-colors ${theme.dimBox} ${isTarget ? (isDarkMode ? 'ring-2 ring-indigo-400/60' : 'ring-2 ring-indigo-400') : ''}`}>
                          <div className="flex flex-col gap-1">
                            <span className={`text-xs font-medium ${theme.dimText}`}>{dim.label}</span>
                            {isTarget && <span className={`text-[10px] font-bold ${isDarkMode ? 'text-indigo-300' : 'text-indigo-600'}`}>🎯 专项目标</span>}
                          </div>
                          <div className="flex items-baseline gap-1">
                            <span className={`text-xl font-bold ${dim.color}`}>{dim.score}</span>
                            <span className="text-[10px] text-slate-400">/25</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="space-y-6 text-sm">
                    <div className={`rounded-2xl border p-5 transition-colors ${theme.advBox}`}>
                      <div className="flex items-center gap-2 mb-4">
                        <div className="h-2 w-2 rounded-full bg-emerald-500 shadow-[0_0_8px_#10b981]" />
                        <h4 className="font-bold text-emerald-600 dark:text-emerald-400">高光时刻 (STAR Anchor)</h4>
                      </div>
                      <ul className="space-y-4">
                        {report.advantages.map((adv, i) => {
                          const point = typeof adv === 'string' ? adv : (adv as any).point;
                          const evidence = typeof adv === 'string' ? '' : (adv as any).evidence;
                          return (
                            <li key={i} className={`flex flex-col pl-4 border-l-2 ${isDarkMode ? 'border-emerald-500/30' : 'border-emerald-300'}`}>
                              <span className={`font-semibold mb-1 ${isDarkMode ? 'text-emerald-300' : 'text-emerald-700'}`}>{point}</span>
                              {evidence && <span className={`text-[13px] leading-relaxed ${theme.modalTextSub}`}>实证：{evidence}</span>}
                            </li>
                          );
                        })}
                      </ul>
                    </div>

                    <div className={`rounded-2xl border p-5 transition-colors ${theme.disBox}`}>
                      <div className="flex items-center gap-2 mb-4">
                        <div className="h-2 w-2 rounded-full bg-rose-500 shadow-[0_0_8px_#f43f5e]" />
                        <h4 className="font-bold text-rose-600 dark:text-rose-400">风险与短板 (Risk Areas)</h4>
                      </div>
                      <ul className="space-y-5">
                        {report.disadvantages.map((dis, i) => {
                          const point = typeof dis === 'string' ? dis : (dis as any).point;
                          const evidence = typeof dis === 'string' ? '' : (dis as any).evidence;
                          const betterAnswer = typeof dis === 'string' ? '' : (dis as any).better_answer_demo;
                          return (
                            <li key={i} className={`flex flex-col pl-4 border-l-2 ${isDarkMode ? 'border-rose-500/30' : 'border-rose-300'}`}>
                              <span className={`font-semibold mb-1 ${isDarkMode ? 'text-rose-300' : 'text-rose-700'}`}>{point}</span>
                              {evidence && <span className={`text-[13px] leading-relaxed mb-2 ${theme.modalTextSub}`}>实证：{evidence}</span>}
                              
                              {betterAnswer && (
                                <div className={`mt-1 rounded-xl bg-gradient-to-r border p-3.5 text-[13px] leading-relaxed transition-colors ${theme.coachBox}`}>
                                  <div className="font-bold mb-1 opacity-90">💡 满分话术 Coach：</div>
                                  {betterAnswer}
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </div>

                    <div className={`rounded-2xl border p-5 mt-6 transition-colors ${theme.adviceBox}`}>
                      <div className="flex items-center gap-2 mb-3">
                        <div className="h-2 w-2 rounded-full bg-indigo-500" />
                        <h4 className="font-bold text-indigo-600 dark:text-indigo-400">HRG 迭代建议 (Actionable Advice)</h4>
                      </div>
                      <p className="leading-relaxed font-medium">
                        {report.actionable_advice}
                      </p>
                    </div>
                  </div>
                </>
              ) : (
                /* === 页签 2：原始对话回放 === */
                <div className="space-y-5 pb-4">
                  <div className={`mb-4 pb-2 border-b text-xs font-bold uppercase tracking-widest ${isDarkMode ? 'text-slate-500 border-white/10' : 'text-slate-400 border-slate-200'}`}>
                    会议实录 (Chat Transcript)
                  </div>
                  {messages.map((m) => (
                    <div key={m.id} className={`flex flex-col ${m.isUser ? "items-end" : "items-start"}`}>
                      <div className="flex items-center gap-2 mb-1 px-1">
                        <span className={`text-[11px] font-medium ${m.isUser ? (isDarkMode ? 'text-indigo-300' : 'text-indigo-600') : theme.cardTextSub}`}>
                          {m.speaker}
                        </span>
                      </div>
                      <div className={`max-w-[90%] rounded-2xl px-4 py-3 text-[13px] leading-relaxed tracking-wide transition-colors duration-300 ${
                        m.isUser 
                          ? "bg-gradient-to-br from-indigo-500 to-purple-600 text-white rounded-br-sm shadow-sm" 
                          : `${theme.aiBubble} rounded-bl-sm`
                      }`}>
                        {m.text}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}