import React, { useEffect, useState, useMemo } from "react";
import {
  Plus,
  Trash2,
  Edit2,
  Scale,
  Sparkles,
  CheckCircle2,
  XCircle,
  Copy,
  Check,
  Search,
  ArrowUp,
  ArrowDown,
  Tag,
  Gauge,
  Brain,
  Layers,
  Cpu,
  Key,
  Folder,
  Thermometer,
  Play,
  RotateCcw,
  Zap,
  MessageSquare,
} from "lucide-react";
import { apiRequest } from "../api/client";
import {
  JudgeProfile,
  JudgeCandidate,
  JudgeTestResponse,
  Provider,
  Credential,
  DiscoveredModel,
  RoutingProfile,
} from "../types";
import { Modal } from "../components/Modal";
import { ProfileContextWindow, contextPresetFor } from "../components/ProfileContextWindow";
import { useI18n } from "../i18n/context";
import { copyText } from "../utils/clipboard";
import { getHiddenModelIds, isModelVisible } from "../utils/models";

export const JUDGE_TEMP_PRESETS = [
  { id: "0.0", label: "0.0", value: 0.0, desc: "Deterministic" },
  { id: "0.1", label: "0.1", value: 0.1, desc: "Recommended for the judge" },
  { id: "0.3", label: "0.3", value: 0.3, desc: "Balanced" },
  { id: "0.7", label: "0.7", value: 0.7, desc: "Standard" },
  { id: "inherit", label: "Inherit", value: null, desc: "Default" },
];

export const REASONING_EFFORT_PRESETS = [
  { id: "inherit", label: "Inherit", desc: "Use the model or request default" },
  { id: "none", label: "Off", desc: "Disable reasoning (reasoning_effort: none)" },
  { id: "low", label: "Low", desc: "Low effort: fast response, basic checks" },
  { id: "medium", label: "Medium", desc: "Medium effort: balanced depth and latency" },
  { id: "high", label: "High", desc: "High effort: deep analysis for complex reasoning" },
  { id: "auto", label: "Auto", desc: "Automatic selection" },
  { id: "custom", label: "Custom", desc: "Custom" },
];

export const COMPLEXITY_PRESETS = [
  { id: "all", label: "Any complexity", desc: "All request types" },
  { id: "low", label: "Low", desc: "Simple questions, quick chat" },
  { id: "medium", label: "Medium", desc: "Analysis, routine coding" },
  { id: "high", label: "High", desc: "Deep reasoning, complex algorithms" },
  { id: "custom", label: "Custom", desc: "" },
];

export const TASK_TYPE_PRESETS = [
  "code",
  "math",
  "reasoning",
  "chat",
  "creative",
  "translation",
  "analysis",
  "summary",
  "agentic",
  "fast",
];

export const JudgeRoutingPage: React.FC = () => {
  const { t, tr, language } = useI18n();
  const [profiles, setProfiles] = useState<JudgeProfile[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [credentials, setCredentials] = useState<Credential[]>([]);
  const [models, setModels] = useState<DiscoveredModel[]>([]);
  const [routingProfiles, setRoutingProfiles] = useState<RoutingProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [strategyFilter, setStrategyFilter] = useState<string>("all");

  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);

  // Modal create/edit state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState<JudgeProfile | null>(null);

  const [formName, setFormName] = useState("");
  const [formSlug, setFormSlug] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formStrategy, setFormStrategy] = useState<"auto" | "complexity" | "task_type">("auto");
  const [formTimeout, setFormTimeout] = useState(60.0);
  const [formEnabled, setFormEnabled] = useState(true);

  // Judge model configuration
  const [formJudgeType, setFormJudgeType] = useState<"model" | "profile">("model");
  const [formJudgeRoutingProfileId, setFormJudgeRoutingProfileId] = useState<number | undefined>(undefined);
  const [formJudgeProviderId, setFormJudgeProviderId] = useState<number>(1);
  const [formJudgeCredTarget, setFormJudgeCredTarget] = useState<string>("all");
  const [formJudgeModelId, setFormJudgeModelId] = useState<number>(1);
  const [formJudgeThinkingPreset, setFormJudgeThinkingPreset] = useState<string>("inherit");
  const [formJudgeCustomThinking, setFormJudgeCustomThinking] = useState<string>("");
  const [formJudgeTempPreset, setFormJudgeTempPreset] = useState<string>("0.1");
  const [formJudgeCustomTemp, setFormJudgeCustomTemp] = useState<string>("");
  const [formSystemPrompt, setFormSystemPrompt] = useState("");
  const [formFallbackCandidateId, setFormFallbackCandidateId] = useState<number | undefined>(undefined);
  const [formFallbackStrongestOnOverflow, setFormFallbackStrongestOnOverflow] = useState(false);
  const [formContextLength, setFormContextLength] = useState<string>("");
  const [formContextPreset, setFormContextPreset] = useState("auto");

  // Candidates list state in modal
  const [formCandidates, setFormCandidates] = useState<JudgeCandidate[]>([]);

  const [editingCandidateIndex, setEditingCandidateIndex] = useState<number | null>(null);

  // Candidate adder state
  const [candType, setCandType] = useState<"model" | "profile">("model");
  const [candTargetProfileId, setCandTargetProfileId] = useState<number>(1);
  const [candProviderId, setCandProviderId] = useState<number>(1);
  const [candCredTarget, setCandCredTarget] = useState<string>("all");
  const [candModelId, setCandModelId] = useState<number>(1);
  const [candLabel, setCandLabel] = useState("");
  const [candTaskTypes, setCandTaskTypes] = useState<string[]>([]);
  const [customTagInput, setCustomTagInput] = useState("");
  const [candComplexityPreset, setCandComplexityPreset] = useState<string>("all");
  const [candCustomComplexity, setCandCustomComplexity] = useState<string>("");
  const [candDescription, setCandDescription] = useState("");
  const [candThinkingPreset, setCandThinkingPreset] = useState<string>("inherit");
  const [candCustomThinking, setCandCustomThinking] = useState<string>("");
  const [candTempPreset, setCandTempPreset] = useState<string>("inherit");
  const [candCustomTemp, setCandCustomTemp] = useState<string>("");

  // Test Evaluation modal state
  const [isTestModalOpen, setIsTestModalOpen] = useState(false);
  const [testingProfile, setTestingProfile] = useState<JudgeProfile | null>(null);
  const [testPrompt, setTestPrompt] = useState("");
  const [testResult, setTestResult] = useState<JudgeTestResponse | null>(null);
  const [testingInProgress, setTestingInProgress] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [j, p, c, m, r] = await Promise.all([
        apiRequest<JudgeProfile[]>("/api/admin/judges"),
        apiRequest<Provider[]>("/api/admin/providers"),
        apiRequest<Credential[]>("/api/admin/credentials"),
        apiRequest<DiscoveredModel[]>("/api/admin/models"),
        apiRequest<RoutingProfile[]>("/api/admin/routes"),
      ]);
      setProfiles(j || []);
      setProviders(p || []);
      setCredentials(c || []);
      setModels(m || []);
      setRoutingProfiles(r || []);

      if (p && p.length > 0) {
        setFormJudgeProviderId(p[0].id);
        setCandProviderId(p[0].id);
      }
      if (m && m.length > 0) {
        setFormJudgeModelId(m[0].id);
        setCandModelId(m[0].id);
      }
      if (r && r.length > 0) {
        setFormJudgeRoutingProfileId(r[0].id);
        setCandTargetProfileId(r[0].id);
      }
    } catch (err) {
      console.error("Failed to load judge routing data:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const copyToClipboard = async (text: string, id: string) => {
    if (!(await copyText(text))) {
      alert(tr("Could not copy to clipboard."));
      return;
    }
    setCopiedSlug(id);
    setTimeout(() => setCopiedSlug(null), 2000);
  };

  const filteredProfiles = useMemo(() => {
    return profiles.filter((p) => {
      const matchesSearch =
        p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        p.slug.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (p.description && p.description.toLowerCase().includes(searchQuery.toLowerCase())) ||
        p.candidates.some(
          (c) =>
            c.label.toLowerCase().includes(searchQuery.toLowerCase()) ||
            c.task_types.some((t) => t.toLowerCase().includes(searchQuery.toLowerCase()))
        );
      const matchesStrategy = strategyFilter === "all" || p.strategy === strategyFilter;
      return matchesSearch && matchesStrategy;
    });
  }, [profiles, searchQuery, strategyFilter]);

  // Helper to count visible models for a provider
  const getProviderVisibleCount = (provId: number): number => {
    const hiddenIds = getHiddenModelIds();
    const countMap = new Set<string>();
    models
      .filter((m) => m.provider_id === provId && isModelVisible(m, hiddenIds))
      .forEach((m) => countMap.add(m.provider_model_id));
    return countMap.size;
  };

  // Only providers that have visible models (or currently selected provider)
  const visibleJudgeProviders = useMemo(() => {
    const hiddenIds = getHiddenModelIds();
    return providers.filter(
      (p) => p.id === formJudgeProviderId || models.some((m) => m.provider_id === p.id && isModelVisible(m, hiddenIds))
    );
  }, [providers, models, formJudgeProviderId]);

  const visibleCandProviders = useMemo(() => {
    const hiddenIds = getHiddenModelIds();
    return providers.filter(
      (p) => p.id === candProviderId || models.some((m) => m.provider_id === p.id && isModelVisible(m, hiddenIds))
    );
  }, [providers, models, candProviderId]);

  // Visible models filtered by selected provider (deduplicated by provider_model_id)
  const judgeModels = useMemo(() => {
    const hiddenIds = getHiddenModelIds();
    const filtered = models.filter(
      (m) => m.provider_id === formJudgeProviderId && isModelVisible(m, hiddenIds)
    );
    const map = new Map<string, DiscoveredModel>();
    filtered.forEach((m) => {
      if (!map.has(m.provider_model_id)) {
        map.set(m.provider_model_id, m);
      }
    });
    return Array.from(map.values()).sort((a, b) =>
      (a.display_name || a.provider_model_id).localeCompare(b.display_name || b.provider_model_id)
    );
  }, [models, formJudgeProviderId]);

  const candModels = useMemo(() => {
    const hiddenIds = getHiddenModelIds();
    const filtered = models.filter(
      (m) => m.provider_id === candProviderId && isModelVisible(m, hiddenIds)
    );
    const map = new Map<string, DiscoveredModel>();
    filtered.forEach((m) => {
      if (!map.has(m.provider_model_id)) {
        map.set(m.provider_model_id, m);
      }
    });
    return Array.from(map.values()).sort((a, b) =>
      (a.display_name || a.provider_model_id).localeCompare(b.display_name || b.provider_model_id)
    );
  }, [models, candProviderId]);

  // Auto-sync selected model if not in filtered list
  useEffect(() => {
    if (judgeModels.length > 0 && !judgeModels.some((m) => m.id === formJudgeModelId)) {
      setFormJudgeModelId(judgeModels[0].id);
    }
  }, [judgeModels, formJudgeModelId]);

  useEffect(() => {
    if (candModels.length > 0 && !candModels.some((m) => m.id === candModelId)) {
      setCandModelId(candModels[0].id);
    }
  }, [candModels, candModelId]);

  // Credentials and groups for Judge
  const judgeCredentials = useMemo(() => {
    return credentials.filter((c) => c.provider_id === formJudgeProviderId && c.enabled);
  }, [credentials, formJudgeProviderId]);

  const judgeGroups = useMemo(() => {
    const s = new Set<string>();
    credentials.forEach((c) => {
      if (c.provider_id === formJudgeProviderId && c.group_name) s.add(c.group_name);
    });
    return Array.from(s);
  }, [credentials, formJudgeProviderId]);

  // Credentials and groups for Candidate Adder
  const candCredentials = useMemo(() => {
    return credentials.filter((c) => c.provider_id === candProviderId && c.enabled);
  }, [credentials, candProviderId]);

  const candGroups = useMemo(() => {
    const s = new Set<string>();
    credentials.forEach((c) => {
      if (c.provider_id === candProviderId && c.group_name) s.add(c.group_name);
    });
    return Array.from(s);
  }, [credentials, candProviderId]);

  const openCreateModal = () => {
    handleCancelCandidateEdit();
    setEditingProfile(null);
    setFormName("");
    setFormSlug("");
    setFormDescription("");
    setFormStrategy("auto");
    setFormTimeout(60.0);
    setFormEnabled(true);
    setFormJudgeType("model");

    const hiddenIds = getHiddenModelIds();
    const firstProv = providers.find((p) =>
      models.some((m) => m.provider_id === p.id && isModelVisible(m, hiddenIds))
    ) || providers[0];

    const firstJudgeModel = firstProv
      ? models.find((m) => m.provider_id === firstProv.id && isModelVisible(m, hiddenIds))
      : models.find((m) => isModelVisible(m, hiddenIds));

    if (firstProv) {
      setFormJudgeProviderId(firstProv.id);
      setCandProviderId(firstProv.id);
    }
    if (firstJudgeModel) {
      setFormJudgeModelId(firstJudgeModel.id);
      setCandModelId(firstJudgeModel.id);
    }
    if (routingProfiles.length > 0) setFormJudgeRoutingProfileId(routingProfiles[0].id);
    setFormJudgeCredTarget("all");
    setFormJudgeThinkingPreset("inherit");
    setFormJudgeCustomThinking("");
    setFormJudgeTempPreset("0.1");
    setFormJudgeCustomTemp("");
    setFormSystemPrompt("");
    setFormFallbackCandidateId(undefined);
    setFormFallbackStrongestOnOverflow(false);
    setFormContextLength("");
    setFormContextPreset("auto");
    setFormCandidates([]);

    setCandComplexityPreset("all");
    setCandCustomComplexity("");
    setCandThinkingPreset("inherit");
    setCandCustomThinking("");
    setCandTempPreset("inherit");
    setCandCustomTemp("");
    setIsModalOpen(true);
  };

  const openEditModal = (p: JudgeProfile) => {
    handleCancelCandidateEdit();
    setEditingProfile(p);
    setFormName(p.name);
    setFormSlug(p.slug);
    setFormDescription(p.description || "");
    setFormStrategy((p.strategy as any) || "auto");
    setFormTimeout(p.timeout_seconds || 60.0);
    setFormEnabled(p.enabled);
    setFormJudgeType((p.judge_type as any) || "model");
    setFormJudgeRoutingProfileId(p.judge_routing_profile_id || undefined);
    setFormJudgeProviderId(p.judge_provider_id || (providers[0]?.id || 1));
    setFormJudgeModelId(p.judge_model_id || (models[0]?.id || 1));

    const hiddenIds = getHiddenModelIds();
    const firstCandProv = providers.find((pr) =>
      models.some((m) => m.provider_id === pr.id && isModelVisible(m, hiddenIds))
    ) || providers[0];
    if (firstCandProv) {
      setCandProviderId(firstCandProv.id);
      const firstCandM = models.find((m) => m.provider_id === firstCandProv.id && isModelVisible(m, hiddenIds));
      if (firstCandM) setCandModelId(firstCandM.id);
    }

    if (p.judge_credential_id) {
      setFormJudgeCredTarget(`cred_${p.judge_credential_id}`);
    } else if (p.judge_credential_group) {
      setFormJudgeCredTarget(`group_${p.judge_credential_group}`);
    } else {
      setFormJudgeCredTarget("all");
    }

    if (p.judge_thinking_effort) {
      const match = REASONING_EFFORT_PRESETS.find((pr) => pr.id === p.judge_thinking_effort);
      if (match && match.id !== "custom") {
        setFormJudgeThinkingPreset(match.id);
        setFormJudgeCustomThinking("");
      } else {
        setFormJudgeThinkingPreset("custom");
        setFormJudgeCustomThinking(p.judge_thinking_effort);
      }
    } else {
      setFormJudgeThinkingPreset("inherit");
      setFormJudgeCustomThinking("");
    }

    if (p.judge_temperature !== null && p.judge_temperature !== undefined) {
      const match = JUDGE_TEMP_PRESETS.find((pr) => pr.value === p.judge_temperature);
      if (match) {
        setFormJudgeTempPreset(match.id);
        setFormJudgeCustomTemp("");
      } else {
        setFormJudgeTempPreset("custom");
        setFormJudgeCustomTemp(String(p.judge_temperature));
      }
    } else {
      setFormJudgeTempPreset("inherit");
      setFormJudgeCustomTemp("");
    }

    setFormSystemPrompt(p.system_prompt || "");
    setFormFallbackCandidateId(p.fallback_candidate_id || undefined);
    setFormFallbackStrongestOnOverflow(Boolean(p.fallback_strongest_on_overflow));
    setFormContextLength(p.context_length ? String(p.context_length) : "");
    setFormContextPreset(contextPresetFor(p.context_length));
    setFormCandidates([...p.candidates]);

    setCandComplexityPreset("all");
    setCandCustomComplexity("");
    setCandThinkingPreset("inherit");
    setCandCustomThinking("");
    setCandTempPreset("inherit");
    setCandCustomTemp("");
    setIsModalOpen(true);
  };

  const handleAddCandidate = () => {
    if (candType === "model" && (!candModelId || candModels.length === 0)) {
      alert(tr("Select a visible candidate model from the catalog."));
      return;
    }
    let credId: number | null = null;
    let credGroup: string | null = null;
    if (candCredTarget.startsWith("cred_")) {
      credId = parseInt(candCredTarget.replace("cred_", ""), 10);
    } else if (candCredTarget.startsWith("group_")) {
      credGroup = candCredTarget.replace("group_", "");
    }

    let effTemp: number | null = null;
    if (candTempPreset === "custom" && candCustomTemp) {
      const val = parseFloat(candCustomTemp);
      if (!isNaN(val)) effTemp = val;
    } else if (candTempPreset !== "inherit") {
      const pr = JUDGE_TEMP_PRESETS.find((p) => p.id === candTempPreset);
      if (pr && pr.value !== null) effTemp = pr.value;
    }

    let effComplexity = "all";
    if (candComplexityPreset === "custom") {
      effComplexity = candCustomComplexity.trim() || "all";
    } else {
      effComplexity = candComplexityPreset;
    }

    let effThinking: string | null = null;
    if (candThinkingPreset === "custom") {
      effThinking = candCustomThinking.trim() || null;
    } else if (candThinkingPreset !== "inherit") {
      effThinking = candThinkingPreset;
    }

    const selectedModel = models.find((m) => m.id === candModelId);
    const selectedRoute = routingProfiles.find((r) => r.id === candTargetProfileId);
    const selectedProv = providers.find((pr) => pr.id === candProviderId);
    const selectedCred = credentials.find((c) => c.id === credId);

    const defaultLabel =
      candType === "profile"
        ? selectedRoute?.name || "Target Route"
        : selectedModel?.display_name || selectedModel?.provider_model_id || "Target Model";

    const newCand: JudgeCandidate = {
      candidate_type: candType,
      target_profile_id: candType === "profile" ? candTargetProfileId : null,
      target_profile_name: selectedRoute?.name,
      target_profile_slug: selectedRoute?.slug,
      provider_id: candType === "model" ? candProviderId : null,
      provider_name: selectedProv?.name,
      credential_id: candType === "model" ? credId : null,
      credential_name: selectedCred?.name,
      credential_group: candType === "model" ? credGroup : null,
      model_id: candType === "model" ? candModelId : null,
      model_name: selectedModel?.display_name || selectedModel?.provider_model_id,
      canonical_slug: selectedModel?.canonical_slug,
      label: candLabel.trim() || defaultLabel,
      task_types: [...candTaskTypes],
      complexity_level: effComplexity,
      description: candDescription.trim() || null,
      thinking_effort: effThinking,
      temperature: effTemp,
      priority_order: formCandidates.length,
      is_active: true,
    };

    if (editingCandidateIndex !== null) {
      setFormCandidates(formCandidates.map((candidate, index) => index === editingCandidateIndex
        ? { ...candidate, ...newCand, id: candidate.id, is_active: candidate.is_active, priority_order: index }
        : candidate));
    } else {
      setFormCandidates([...formCandidates, newCand]);
    }
    handleCancelCandidateEdit();
  };

  const handleCancelCandidateEdit = () => {
    setEditingCandidateIndex(null);
    setCandType("model");
    setCandCredTarget("all");
    setCustomTagInput("");
    setCandLabel("");
    setCandTaskTypes([]);
    setCandDescription("");
    setCandComplexityPreset("all");
    setCandCustomComplexity("");
    setCandThinkingPreset("inherit");
    setCandCustomThinking("");
    setCandTempPreset("inherit");
    setCandCustomTemp("");
  };

  const handleEditCandidate = (index: number) => {
    const c = formCandidates[index];
    if (!c) return;

    setCandType(c.candidate_type);
    if (c.target_profile_id) setCandTargetProfileId(c.target_profile_id);
    if (c.provider_id) setCandProviderId(c.provider_id);
    if (c.model_id) setCandModelId(c.model_id);
    if (c.credential_id) {
      setCandCredTarget(`cred_${c.credential_id}`);
    } else if (c.credential_group) {
      setCandCredTarget(`group_${c.credential_group}`);
    } else {
      setCandCredTarget("all");
    }

    setCandLabel(c.label);
    setCandTaskTypes([...(c.task_types || [])]);
    setCandDescription(c.description || "");

    // Complexity
    const compPreset = COMPLEXITY_PRESETS.find((p) => p.id === c.complexity_level);
    if (compPreset && compPreset.id !== "custom") {
      setCandComplexityPreset(compPreset.id);
      setCandCustomComplexity("");
    } else {
      setCandComplexityPreset("custom");
      setCandCustomComplexity(c.complexity_level);
    }

    // Thinking Effort
    if (c.thinking_effort) {
      const thPreset = REASONING_EFFORT_PRESETS.find((p) => p.id === c.thinking_effort);
      if (thPreset && thPreset.id !== "custom") {
        setCandThinkingPreset(thPreset.id);
        setCandCustomThinking("");
      } else {
        setCandThinkingPreset("custom");
        setCandCustomThinking(c.thinking_effort);
      }
    } else {
      setCandThinkingPreset("inherit");
      setCandCustomThinking("");
    }

    // Temperature
    if (c.temperature !== null && c.temperature !== undefined) {
      const tMatch = JUDGE_TEMP_PRESETS.find((p) => p.value === c.temperature);
      if (tMatch) {
        setCandTempPreset(tMatch.id);
        setCandCustomTemp("");
      } else {
        setCandTempPreset("custom");
        setCandCustomTemp(String(c.temperature));
      }
    } else {
      setCandTempPreset("inherit");
      setCandCustomTemp("");
    }

    setEditingCandidateIndex(index);
  };

  const handleRemoveCandidate = (index: number) => {
    if (index === editingCandidateIndex) handleCancelCandidateEdit();
    else if (editingCandidateIndex !== null && index < editingCandidateIndex) setEditingCandidateIndex(editingCandidateIndex - 1);
    if (formCandidates[index]?.id === formFallbackCandidateId) setFormFallbackCandidateId(undefined);
    setFormCandidates(formCandidates.filter((_, i) => i !== index));
  };

  const handleMoveCandidate = (index: number, direction: "up" | "down") => {
    const targetIdx = direction === "up" ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= formCandidates.length) return;
    const nextList = [...formCandidates];
    const temp = nextList[index];
    nextList[index] = nextList[targetIdx];
    nextList[targetIdx] = temp;
    // Update priority orders
    if (editingCandidateIndex === index) setEditingCandidateIndex(targetIdx);
    else if (editingCandidateIndex === targetIdx) setEditingCandidateIndex(index);
    setFormCandidates(nextList.map((c, idx) => ({ ...c, priority_order: idx })));
  };

  const toggleTaskTag = (tag: string) => {
    if (candTaskTypes.includes(tag)) {
      setCandTaskTypes(candTaskTypes.filter((t) => t !== tag));
    } else {
      setCandTaskTypes([...candTaskTypes, tag]);
    }
  };

  const handleAddCustomTag = () => {
    const clean = customTagInput.trim().toLowerCase();
    if (clean && !candTaskTypes.includes(clean)) {
      setCandTaskTypes([...candTaskTypes, clean]);
      setCustomTagInput("");
    }
  };

  const handleSaveProfile = async () => {
    if (editingCandidateIndex !== null) {
      alert(tr("Update or Cancel the candidate edit before saving the profile."));
      return;
    }
    if (formContextPreset === "custom" && (!Number.isInteger(Number(formContextLength)) || Number(formContextLength) <= 0)) {
      alert(tr("Enter a positive whole number for the context window."));
      return;
    }
    if (!formName.trim()) {
      alert(tr("Enter a profile name."));
      return;
    }
    const cleanSlug = formSlug.trim() || formName.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "-");

    if (formCandidates.length === 0) {
      alert(tr("Add at least one candidate."));
      return;
    }

    if (formJudgeType === "model" && (!formJudgeModelId || judgeModels.length === 0)) {
      alert(tr("Select a visible judge model from the catalog."));
      return;
    }

    let judgeCredId: number | null = null;
    let judgeCredGroup: string | null = null;
    if (formJudgeCredTarget.startsWith("cred_")) {
      judgeCredId = parseInt(formJudgeCredTarget.replace("cred_", ""), 10);
    } else if (formJudgeCredTarget.startsWith("group_")) {
      judgeCredGroup = formJudgeCredTarget.replace("group_", "");
    }

    let effJudgeTemp: number | null = null;
    if (formJudgeTempPreset === "custom" && formJudgeCustomTemp) {
      const val = parseFloat(formJudgeCustomTemp);
      if (!isNaN(val)) effJudgeTemp = val;
    } else if (formJudgeTempPreset !== "inherit") {
      const pr = JUDGE_TEMP_PRESETS.find((p) => p.id === formJudgeTempPreset);
      if (pr && pr.value !== null) effJudgeTemp = pr.value;
    }

    let effJudgeThinking: string | null = null;
    if (formJudgeThinkingPreset === "custom" && formJudgeCustomThinking) {
      effJudgeThinking = formJudgeCustomThinking.trim() || null;
    } else if (formJudgeThinkingPreset !== "inherit") {
      effJudgeThinking = formJudgeThinkingPreset;
    }

    const payload = {
      name: formName.trim(),
      slug: cleanSlug,
      description: formDescription.trim() || null,
      strategy: formStrategy,
      judge_type: formJudgeType,
      judge_routing_profile_id: formJudgeType === "profile" ? formJudgeRoutingProfileId : null,
      judge_provider_id: formJudgeType === "model" ? formJudgeProviderId : null,
      judge_credential_id: formJudgeType === "model" ? judgeCredId : null,
      judge_credential_group: formJudgeType === "model" ? judgeCredGroup : null,
      judge_model_id: formJudgeType === "model" ? formJudgeModelId : null,
      judge_thinking_effort: formJudgeType === "model" ? effJudgeThinking : null,
      judge_temperature: effJudgeTemp,
      system_prompt: formSystemPrompt.trim() || null,
      fallback_candidate_id: formFallbackCandidateId || null,
      fallback_strongest_on_overflow: formFallbackStrongestOnOverflow,
      context_length: formContextPreset === "auto" ? null : Number(formContextPreset === "custom" ? formContextLength : formContextPreset),
      timeout_seconds: formTimeout,
      enabled: formEnabled,
      candidates: formCandidates.map((c, idx) => ({
        candidate_type: c.candidate_type,
        target_profile_id: c.target_profile_id,
        provider_id: c.provider_id,
        credential_id: c.credential_id,
        credential_group: c.credential_group,
        model_id: c.model_id,
        thinking_effort: c.thinking_effort,
        temperature: c.temperature,
        priority_order: idx,
        label: c.label,
        task_types: c.task_types,
        complexity_level: c.complexity_level,
        description: c.description,
        is_active: c.is_active,
      })),
    };

    try {
      if (editingProfile) {
        await apiRequest(`/api/admin/judges/${editingProfile.id}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest("/api/admin/judges", {
          method: "POST",
          body: JSON.stringify(payload),
        });
      }
      setIsModalOpen(false);
      await loadData();
    } catch (err: any) {
      alert(tr("Failed to save judge profile: {error}", { error: err.message || String(err) }));
    }
  };

  const handleDeleteProfile = async (id: number, name: string) => {
    if (!confirm(tr("Delete {name}?", { name }))) return;
    try {
      await apiRequest(`/api/admin/judges/${id}`, { method: "DELETE" });
      await loadData();
    } catch (err: any) {
      alert(tr("Failed to delete profile: {error}", { error: err.message || String(err) }));
    }
  };

  const handleToggleEnabled = async (p: JudgeProfile) => {
    try {
      await apiRequest(`/api/admin/judges/${p.id}`, {
        method: "PUT",
        body: JSON.stringify({ enabled: !p.enabled }),
      });
      await loadData();
    } catch (err: any) {
      alert(tr("Failed to change status: {error}", { error: err.message || String(err) }));
    }
  };

  const openTestModal = (p: JudgeProfile) => {
    setTestingProfile(p);
    setTestPrompt("Напиши быстрый скрипт для парсинга логов на Python с обработкой регулярных выражений.");
    setTestResult(null);
    setTestError(null);
    setIsTestModalOpen(true);
  };

  const runTestEvaluation = async () => {
    if (!testingProfile || !testPrompt.trim()) return;
    setTestingInProgress(true);
    setTestError(null);
    setTestResult(null);
    try {
      const res = await apiRequest<JudgeTestResponse>(`/api/admin/judges/${testingProfile.id}/test`, {
        method: "POST",
        body: JSON.stringify({ prompt: testPrompt.trim() }),
      });
      setTestResult(res);
    } catch (err: any) {
      setTestError(err.message || String(err));
    } finally {
      setTestingInProgress(false);
    }
  };

  const strategyLabels: Record<string, string> = {
    auto: tr("Auto (complexity and task type)"),
    complexity: tr("Complexity only"),
    task_type: tr("Task type only"),
  };
  const formatNumber = new Intl.NumberFormat(language);

  const getComplexityBadge = (level: string) => {
    switch (level) {
      case "high":
        return <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/20">{tr("High")}</span>;
      case "medium":
        return <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/20">{tr("Medium")}</span>;
      case "low":
        return <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">{tr("Low")}</span>;
      case "all":
        return <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-sky-500/10 text-sky-400 border border-sky-500/20">{tr("Any complexity")}</span>;
      default:
        return (
          <span
            className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-purple-500/15 text-purple-300 border border-purple-500/30 flex items-center gap-1"
            title={tr("Custom complexity: {level}", { level })}
          >
            <Tag size={9} className="text-purple-400 shrink-0" />
            <span className="truncate max-w-[120px]">{level}</span>
          </span>
        );
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-gradient-to-tr from-amber-500/20 via-orange-500/15 to-violet-500/10 border border-amber-500/20 text-amber-400 shadow-lg shadow-amber-500/5">
              <Scale size={24} />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
                {t.nav.judge}
                <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-400">
                  {tr("AI classifier")}
                </span>
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">
                {tr("The judge classifies each request and routes it to a suitable candidate.")}
              </p>
            </div>
          </div>
        </div>

        <button
          onClick={openCreateModal}
          className="btn-press flex items-center justify-center gap-2 px-4 py-2.5 bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 hover:from-amber-400 hover:to-orange-500 text-white rounded-xl text-xs font-semibold shadow-lg shadow-amber-500/20 border border-amber-400/20 transition-all cursor-pointer"
        >
          <Plus size={16} />
          <span>{tr("Create judge profile")}</span>
        </button>
      </div>

      {/* Control Bar: Search & Strategy Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search size={14} className="absolute start-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={tr("Search judge profiles…")}
            aria-label={tr("Search judge profiles…")}
            className="w-full bg-slate-900/60 border border-white/[0.08] rounded-xl ps-9 pe-4 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500/50"
          />
        </div>
        <div className="flex items-center gap-2">
          <select
            aria-label={tr("Evaluation strategy")}
            value={strategyFilter}
            onChange={(e) => setStrategyFilter(e.target.value)}
            className="bg-slate-900/60 border border-white/[0.08] rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-amber-500/50"
          >
            <option value="all">{tr("All strategies")}</option>
            <option value="auto">{strategyLabels.auto}</option>
            <option value="complexity">{strategyLabels.complexity}</option>
            <option value="task_type">{strategyLabels.task_type}</option>
          </select>
          <button
            onClick={loadData}
            className="p-2 bg-slate-900/60 hover:bg-slate-800 border border-white/[0.08] rounded-xl text-slate-400 hover:text-white transition-colors"
            title={tr("Refresh")}
          >
            <RotateCcw size={14} />
          </button>
        </div>
      </div>

      {/* Profile Cards Grid */}
      {loading ? (
        <div className="p-12 text-center text-xs text-slate-500">{tr("Loading profiles...")}</div>
      ) : filteredProfiles.length === 0 ? (
        <div className="p-12 text-center rounded-2xl bg-slate-900/30 border border-white/[0.06] text-slate-400 space-y-3">
          <Scale size={32} className="mx-auto text-slate-600 opacity-60" />
          <div className="text-sm font-medium text-slate-300">{tr("No judge profiles found")}</div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {tr("Create a profile, choose a judge, and add candidates for different task types and complexity levels.")}
          </p>
          <button
            onClick={openCreateModal}
            className="px-3.5 py-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/20 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus size={14} /> {tr("Create profile")}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {filteredProfiles.map((p) => {
            const judgeIsJev = p.judge_model_type === "jev";
            return (
              <div
                key={p.id}
                className="bg-slate-900/70 border border-white/[0.07] hover:border-amber-500/30 rounded-2xl p-5 shadow-xl transition-all space-y-4"
              >
                {/* Top Row: Name, Slug, Status, Actions */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2.5">
                      <h3 className="font-bold text-slate-100 text-sm">{p.name}</h3>
                      <button
                        onClick={() => copyToClipboard(`judge/${p.slug}`, `p_${p.id}`)}
                        className="flex items-center gap-1 px-2 py-0.5 bg-slate-950/70 hover:bg-white/[0.08] text-slate-300 hover:text-white rounded-lg text-[11px] font-mono border border-white/[0.06] transition-colors"
                        title={tr("Copy model ID")}
                      >
                        {copiedSlug === `p_${p.id}` ? (
                          <>
                            <Check size={12} className="text-emerald-400" />
                            <span className="text-emerald-400">{tr("Copied!")}</span>
                          </>
                        ) : (
                          <>
                            <Copy size={12} className="text-slate-400" />
                            <span>judge/{p.slug}</span>
                          </>
                        )}
                      </button>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-amber-500/10 text-amber-300 border border-amber-500/20">
                        {strategyLabels[p.strategy] ?? p.strategy}
                      </span>
                      {p.fallback_strongest_on_overflow && (
                        <span
                          className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-amber-400/10 text-amber-400 border border-amber-400/25 flex items-center gap-1"
                          title={tr("Use the strongest candidate when the judge context overflows.")}
                        >
                          <Zap size={10} />
                          <span>{tr("Context overflow fallback")}</span>
                        </span>
                      )}
                    </div>
                    {p.description && <p className="text-xs text-slate-400">{p.description}</p>}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={`/playground?model=judge/${encodeURIComponent(p.slug)}`}
                      className="btn-press flex items-center gap-1.5 px-3 py-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 hover:text-amber-200 border border-amber-500/20 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                      title={tr("Test in Playground")}
                    >
                      <MessageSquare size={13} />
                      <span>{tr("Playground")}</span>
                    </a>
                    <button
                      onClick={() => openTestModal(p)}
                      className="btn-press flex items-center gap-1.5 px-3 py-1.5 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 hover:text-indigo-200 border border-indigo-500/20 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                      title={tr("Test judge")}
                    >
                      <Play size={13} />
                      <span>{tr("Test judge")}</span>
                    </button>
                    <button
                      onClick={() => handleToggleEnabled(p)}
                      className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition-colors cursor-pointer ${
                        p.enabled
                          ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20 hover:bg-emerald-500/20"
                          : "bg-slate-800 text-slate-400 border-white/[0.06] hover:bg-slate-700"
                      }`}
                    >
                      {p.enabled ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
                      <span>{p.enabled ? tr("Enabled") : tr("Disabled")}</span>
                    </button>
                    <button
                      onClick={() => openEditModal(p)}
                      className="p-1.5 text-slate-400 hover:text-white bg-slate-800/80 hover:bg-slate-700 border border-white/[0.06] rounded-xl transition-colors cursor-pointer"
                      title={tr("Edit")}
                    >
                      <Edit2 size={14} />
                    </button>
                    <button
                      onClick={() => handleDeleteProfile(p.id, p.name)}
                      className="p-1.5 text-rose-400 hover:text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 rounded-xl transition-colors cursor-pointer"
                      title={tr("Delete")}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                {/* Judge Engine Section */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-slate-950/50 p-3 rounded-xl border border-white/[0.04] text-xs">
                  <div className="space-y-1">
                    <span className="text-[11px] text-slate-500 uppercase tracking-wider font-semibold flex items-center gap-1.5">
                      <Scale size={13} className="text-amber-400" /> {tr("Judge Model")}
                    </span>
                    <div className="font-medium text-slate-200 flex items-center gap-1.5">
                      {p.judge_type === "profile" ? (
                        <span className="text-indigo-300 flex items-center gap-1">
                          <Folder size={12} /> route/{p.judge_routing_profile_slug}
                        </span>
                      ) : (
                        <>
                          <span>{p.judge_model_name || p.judge_canonical_slug || tr("None")}</span>
                          {judgeIsJev && (
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-purple-500/20 text-purple-300 border border-purple-500/30">
                              JEV
                            </span>
                          )}
                        </>
                      )}
                    </div>
                    {p.judge_type === "model" && p.judge_provider_name && (
                      <div className="text-[11px] text-slate-400">{tr("Provider")}: {p.judge_provider_name}</div>
                    )}
                  </div>

                  <div className="space-y-1">
                    <span className="text-[11px] text-slate-500 uppercase tracking-wider font-semibold flex items-center gap-1.5">
                      <Thermometer size={13} className="text-amber-400" /> {tr("Judge settings")}
                    </span>
                    <div className="text-slate-300">
                      {tr("Temperature")}: <span className="font-mono text-amber-300">{p.judge_temperature ?? tr("Default")}</span>
                      {p.judge_thinking_effort && (
                        <span className="ms-2 font-mono text-purple-300">{tr("Judge Reasoning Effort")}: {p.judge_thinking_effort}</span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400">{tr("Timeout (seconds)")}: {formatNumber.format(p.timeout_seconds)}</div>
                  </div>

                  <div className="space-y-1">
                    <span className="text-[11px] text-slate-500 uppercase tracking-wider font-semibold flex items-center gap-1.5">
                      <Zap size={13} className="text-amber-400" /> {tr("Candidate pool")}
                    </span>
                    <div className="text-slate-300 font-semibold flex items-center gap-2">
                      <span>{formatNumber.format(p.candidates.length)}</span>
                      {p.fallback_candidate_id && (
                        <span className="text-[10px] text-emerald-400 font-normal">
                          ({tr("Fallback candidate")}: #{p.fallback_candidate_id})
                        </span>
                      )}
                    </div>
                    {p.system_prompt && (
                      <div className="text-[11px] text-slate-400 truncate max-w-xs" title={p.system_prompt}>
                        {tr("System Prompt")}: {p.system_prompt}
                      </div>
                    )}
                  </div>
                </div>

                {/* Candidates List Preview */}
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center justify-between">
                    <span>{tr("Ordered Candidates")}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {p.candidates.map((c, idx) => (
                      <div
                        key={c.id || idx}
                        className="bg-slate-950/60 border border-white/[0.05] rounded-xl p-3 space-y-2 hover:border-white/[0.12] transition-colors"
                      >
                        <div className="flex items-center justify-between gap-1 flex-wrap">
                          <span className="font-semibold text-slate-200 text-xs flex items-center gap-1.5 truncate">
                            <span className="w-4 h-4 rounded-full bg-slate-800 text-slate-400 text-[10px] flex items-center justify-center font-mono shrink-0">
                              {idx + 1}
                            </span>
                            <span className="truncate">{c.label}</span>
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            {c.thinking_effort && (
                              <span
                                className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-purple-500/15 text-purple-300 border border-purple-500/25 flex items-center gap-1"
                                title={tr("Reasoning Effort (CoT)")}
                              >
                                <Brain size={10} className="text-purple-400 shrink-0" />
                                <span>{c.thinking_effort}</span>
                              </span>
                            )}
                            {getComplexityBadge(c.complexity_level)}
                          </div>
                        </div>

                        <div className="text-[11px] text-slate-400 truncate font-mono">
                          {c.candidate_type === "profile" ? (
                            <span className="text-indigo-300">route/{c.target_profile_slug}</span>
                          ) : (
                            <span>{c.model_name || c.canonical_slug}</span>
                          )}
                        </div>

                        {c.task_types && c.task_types.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {c.task_types.map((tag) => (
                              <span
                                key={tag}
                                className="px-1.5 py-0.5 bg-slate-800/80 text-slate-300 rounded text-[10px] font-mono border border-white/[0.05]"
                              >
                                #{tag}
                              </span>
                            ))}
                          </div>
                        )}

                        {c.description && (
                          <p className="text-[11px] text-slate-400 line-clamp-2 italic">{c.description}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Create / Edit Profile */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingProfile ? tr("Edit profile: {name}", { name: editingProfile.name }) : tr("New judge profile")}
        maxWidth="2xl"
      >
        <div className="space-y-5 text-xs">
          {/* Main Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-400 font-medium mb-1">{tr("Profile name")} *</label>
              <input
                type="text"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder={tr("Profile name")}
                className="w-full bg-slate-950 border border-white/[0.09] rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-500"
              />
            </div>
            <div>
              <label className="block text-slate-400 font-medium mb-1">{t.common.slug} (URL / API ID) *</label>
              <div className="flex items-center">
                <span className="px-2.5 py-2 bg-slate-800 text-slate-400 border border-r-0 border-white/[0.09] rounded-l-xl font-mono text-xs">
                  judge/
                </span>
                <input
                  type="text"
                  value={formSlug}
                  onChange={(e) => setFormSlug(e.target.value)}
                  placeholder="smart-expert"
                  className="w-full bg-slate-950 border border-white/[0.09] rounded-r-xl px-3 py-2 text-white font-mono focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-slate-400 font-medium mb-1">{tr("Description (optional)")}</label>
            <input
              type="text"
              value={formDescription}
              onChange={(e) => setFormDescription(e.target.value)}
              placeholder={tr("Description (optional)")}
              className="w-full bg-slate-950 border border-white/[0.09] rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-500"
            />
          </div>

          {/* Strategy, Timeout & Active */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-slate-400 font-medium mb-1">{tr("Evaluation strategy")}</label>
              <select
                value={formStrategy}
                onChange={(e) => setFormStrategy(e.target.value as any)}
                className="w-full bg-slate-950 border border-white/[0.09] rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-500"
              >
                <option value="auto">{strategyLabels.auto}</option>
                <option value="complexity">{strategyLabels.complexity}</option>
                <option value="task_type">{strategyLabels.task_type}</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-400 font-medium mb-1">{tr("Timeout (seconds)")}</label>
              <input
                type="number"
                value={formTimeout}
                onChange={(e) => setFormTimeout(parseFloat(e.target.value) || 30.0)}
                className="w-full bg-slate-950 border border-white/[0.09] rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-500"
              />
            </div>
            <div className="flex items-center gap-2 pt-6">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formEnabled}
                  onChange={(e) => setFormEnabled(e.target.checked)}
                  className="rounded bg-slate-950 border-white/[0.09] text-amber-500 focus:ring-0"
                />
                <span className="text-slate-300 font-medium">{tr("Enabled")}</span>
              </label>
            </div>
          </div>

          <ProfileContextWindow preset={formContextPreset} customValue={formContextLength}
            onPresetChange={setFormContextPreset} onCustomChange={setFormContextLength} />

          {/* Section: Judge Model Configuration */}
          <div className="p-4 bg-slate-950/60 border border-amber-500/20 rounded-2xl space-y-3">
            <h4 className="font-bold text-amber-400 text-xs flex items-center gap-2">
              <Scale size={15} /> {tr("Judge settings")}
            </h4>
            <p className="text-[11px] text-slate-400">
              {tr("The judge classifies each request and routes it to a suitable candidate.")}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-400 font-medium mb-1">{tr("Judge Type")}</label>
                <select
                  value={formJudgeType}
                  onChange={(e) => setFormJudgeType(e.target.value as any)}
                  className="w-full bg-slate-900 border border-white/[0.09] rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-500"
                >
                  <option value="model">{tr("Direct model (LLM or JEV SystemOne)")}</option>
                  <option value="profile">{tr("Judge Fallback Route")}</option>
                </select>
              </div>

              {formJudgeType === "profile" ? (
                <div>
                  <label className="block text-slate-400 font-medium mb-1">{tr("Judge Fallback Route")}</label>
                  <select
                    value={formJudgeRoutingProfileId || ""}
                    onChange={(e) => setFormJudgeRoutingProfileId(parseInt(e.target.value, 10))}
                    className="w-full bg-slate-900 border border-white/[0.09] rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-500"
                  >
                    {routingProfiles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} (route/{r.slug})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="block text-slate-400 font-medium mb-1">{tr("Provider")}</label>
                  <select
                    value={formJudgeProviderId}
                    onChange={(e) => {
                      const pid = parseInt(e.target.value, 10);
                      setFormJudgeProviderId(pid);
                      const hiddenIds = getHiddenModelIds();
                      const pm = models.find((m) => m.provider_id === pid && isModelVisible(m, hiddenIds));
                      if (pm) setFormJudgeModelId(pm.id);
                    }}
                    className="w-full bg-slate-900 border border-white/[0.09] rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-500"
                  >
                    {visibleJudgeProviders.map((pr) => {
                      const count = getProviderVisibleCount(pr.id);
                      return (
                        <option key={pr.id} value={pr.id}>
                          {pr.name} ({formatNumber.format(count)})
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}
            </div>

            {formJudgeType === "model" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 font-medium mb-1">
                    {tr("Judge Model")} — {tr("Visible: {count}", { count: formatNumber.format(judgeModels.length) })}
                  </label>
                  <select
                    value={formJudgeModelId}
                    onChange={(e) => setFormJudgeModelId(parseInt(e.target.value, 10))}
                    className="w-full bg-slate-900 border border-white/[0.09] rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-500 font-mono text-xs"
                    disabled={judgeModels.length === 0}
                  >
                    {judgeModels.length === 0 ? (
                      <option value="">{tr("No visible models for this provider")}</option>
                    ) : (
                      judgeModels.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.display_name || m.provider_model_id} {m.model_type === "jev" ? "⚡ [JEV]" : ""}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-400 font-medium mb-1">{tr("Credentials")}</label>
                  <select
                    value={formJudgeCredTarget}
                    onChange={(e) => setFormJudgeCredTarget(e.target.value)}
                    className="w-full bg-slate-900 border border-white/[0.09] rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-500"
                  >
                    <option value="all">{tr("Auto (any enabled key)")}</option>
                    {judgeGroups.map((g) => (
                      <option key={g} value={`group_${g}`}>
                        {tr("Group")}: {g}
                      </option>
                    ))}
                    {judgeCredentials.map((c) => (
                      <option key={c.id} value={`cred_${c.id}`}>
                        {tr("API key")}: {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {formJudgeType === "model" && (
                <div>
                  <label className="block text-slate-400 font-medium mb-1 flex items-center gap-1.5">
                    <Brain size={12} className="text-purple-400" />
                    <span>{tr("Judge Reasoning Effort")}</span>
                  </label>
                  <div className="flex gap-2">
                    <select
                      value={formJudgeThinkingPreset}
                      onChange={(e) => setFormJudgeThinkingPreset(e.target.value)}
                      className="flex-1 bg-slate-900 border border-white/[0.09] rounded-xl px-2.5 py-2 text-white text-xs focus:outline-none focus:border-amber-500"
                    >
                      {REASONING_EFFORT_PRESETS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {tr(p.label)}
                        </option>
                      ))}
                    </select>
                    {formJudgeThinkingPreset === "custom" && (
                      <input
                        type="text"
                        value={formJudgeCustomThinking}
                        onChange={(e) => setFormJudgeCustomThinking(e.target.value)}
                        placeholder="high"
                        aria-label={tr("Judge Reasoning Effort")}
                        className="w-24 bg-slate-900 border border-purple-500/40 rounded-xl px-2 py-2 text-purple-200 font-mono text-xs"
                      />
                    )}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-slate-400 font-medium mb-1">{tr("Judge Temperature")}</label>
                <div className="flex gap-2">
                  <select
                    value={formJudgeTempPreset}
                    onChange={(e) => setFormJudgeTempPreset(e.target.value)}
                    className="flex-1 bg-slate-900 border border-white/[0.09] rounded-xl px-2.5 py-2 text-white text-xs focus:outline-none focus:border-amber-500"
                  >
                    {JUDGE_TEMP_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {tr(p.label)} — {tr(p.desc)}
                      </option>
                    ))}
                    <option value="custom">{tr("Custom")}</option>
                  </select>
                  {formJudgeTempPreset === "custom" && (
                    <input
                      type="number"
                      step="0.05"
                      min="0"
                      max="2"
                      value={formJudgeCustomTemp}
                      onChange={(e) => setFormJudgeCustomTemp(e.target.value)}
                      placeholder="0.1"
                      className="w-20 bg-slate-900 border border-white/[0.09] rounded-xl px-2 py-2 text-white font-mono text-xs"
                    />
                  )}
                </div>
              </div>

              <div>
                <label className="block text-slate-400 font-medium mb-1">{tr("Fallback candidate")}</label>
                <select
                  value={formFallbackCandidateId || ""}
                  onChange={(e) => setFormFallbackCandidateId(e.target.value ? parseInt(e.target.value, 10) : undefined)}
                  className="w-full bg-slate-900 border border-white/[0.09] rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-500 text-xs"
                >
                  <option value="">{tr("Default (candidate #1)")}</option>
                  {formCandidates.map((c, idx) => (
                    <option key={c.id || idx} value={c.id || idx}>
                      #{idx + 1}: {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="pt-2 border-t border-white/[0.06] space-y-3">
              <div className="flex items-start justify-between gap-4 p-3 bg-white/[0.02] border border-white/[0.06] rounded-xl hover:border-amber-500/30 transition-all">
                <div className="space-y-0.5">
                  <label className="text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer" htmlFor="toggle-overflow-strongest">
                    <Zap size={14} className="text-amber-400" />
                    {tr("Use the strongest candidate when the judge context overflows.")}
                  </label>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    {tr("If the prompt exceeds the context window or the judge reports an overflow, the strongest candidate handles the request without the judge.")}
                  </p>
                </div>
                <input
                  type="checkbox"
                  id="toggle-overflow-strongest"
                  checked={formFallbackStrongestOnOverflow}
                  onChange={(e) => setFormFallbackStrongestOnOverflow(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-white/20 bg-slate-900 text-amber-500 focus:ring-amber-500 focus:ring-offset-slate-900 cursor-pointer"
                />
              </div>


            </div>

            <div>
              <label className="block text-slate-400 font-medium mb-1">
                {tr("System Prompt")}
              </label>
              <textarea
                rows={2}
                value={formSystemPrompt}
                onChange={(e) => setFormSystemPrompt(e.target.value)}
                placeholder={tr("Instructions (optional)")}
                className="w-full bg-slate-900 border border-white/[0.09] rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-500 text-xs"
              />
            </div>
          </div>

          {/* Section: Candidates Manager */}
          <div className="p-4 bg-slate-950/60 border border-white/[0.08] rounded-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="font-bold text-slate-200 text-xs flex items-center gap-2">
                  <Layers size={15} className="text-amber-400" /> {tr("Candidate pool")} ({formatNumber.format(formCandidates.length)})
                </h4>
                <p className="text-[11px] text-slate-400">
                  {tr("Add candidates by specialty and complexity.")}
                </p>
              </div>
            </div>

            {/* Configured Candidates List */}
            {formCandidates.length > 0 ? (
              <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                {formCandidates.map((c, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between p-3 bg-slate-900 border border-white/[0.06] rounded-xl text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-5 h-5 rounded-full bg-slate-800 text-slate-300 font-mono text-[10px] flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-200 flex items-center gap-2 flex-wrap">
                          <span className="truncate">{c.label}</span>
                          {c.thinking_effort && (
                            <span
                              className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-purple-500/15 text-purple-300 border border-purple-500/25 flex items-center gap-1"
                              title={tr("Reasoning Effort (CoT)")}
                            >
                              <Brain size={10} className="text-purple-400 shrink-0" />
                              <span>{c.thinking_effort}</span>
                            </span>
                          )}
                          {getComplexityBadge(c.complexity_level)}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono truncate">
                          {c.candidate_type === "profile"
                            ? `route/${c.target_profile_slug}`
                            : c.model_name || c.canonical_slug}
                        </div>
                        {c.task_types && c.task_types.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {c.task_types.map((t) => (
                              <span key={t} className="px-1.5 py-0.2 bg-slate-800 text-slate-300 rounded text-[9px]">
                                #{t}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0 ml-2">
                      <button
                        type="button"
                        onClick={() => handleEditCandidate(idx)}
                        className="p-1 hover:bg-amber-500/20 text-slate-400 hover:text-amber-300 rounded transition-colors"
                        title={tr("Edit candidate")}
                      >
                        <Edit2 size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveCandidate(idx, "up")}
                        disabled={idx === 0}
                        className="p-1 hover:bg-slate-800 disabled:opacity-30 rounded text-slate-400 hover:text-white"
                        title={tr("Move up")}
                      >
                        <ArrowUp size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveCandidate(idx, "down")}
                        disabled={idx === formCandidates.length - 1}
                        className="p-1 hover:bg-slate-800 disabled:opacity-30 rounded text-slate-400 hover:text-white"
                        title={tr("Move down")}
                      >
                        <ArrowDown size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveCandidate(idx)}
                        className="p-1 hover:bg-rose-500/20 text-rose-400 rounded transition-colors"
                        title={tr("Remove candidate")}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-4 text-center text-xs text-slate-500 border border-dashed border-white/[0.08] rounded-xl">
                {tr("No candidates yet. Add one below.")}
              </div>
            )}

            {/* Add Candidate Form Box */}
            <div className="p-3.5 bg-slate-900/90 border border-white/[0.07] rounded-xl space-y-3">
              <span className="font-semibold text-slate-300 text-xs flex items-center gap-1.5">
                <Plus size={13} className="text-amber-400" /> {tr("Add Candidate")}
              </span>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">{tr("Target type")}</label>
                  <select
                    value={candType}
                    onChange={(e) => setCandType(e.target.value as any)}
                    className="w-full bg-slate-950 border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-white"
                  >
                    <option value="model">{tr("Direct model")}</option>
                    <option value="profile">{tr("Fallback route")}</option>
                  </select>
                </div>

                {candType === "profile" ? (
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] text-slate-400 mb-1">{tr("Fallback route")}</label>
                    <select
                      value={candTargetProfileId}
                      onChange={(e) => setCandTargetProfileId(parseInt(e.target.value, 10))}
                      className="w-full bg-slate-950 border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-white"
                    >
                      {routingProfiles.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} (route/{r.slug})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">{tr("Provider")}</label>
                      <select
                        value={candProviderId}
                        onChange={(e) => {
                          const pid = parseInt(e.target.value, 10);
                          setCandProviderId(pid);
                          const hiddenIds = getHiddenModelIds();
                          const m = models.find((mod) => mod.provider_id === pid && isModelVisible(mod, hiddenIds));
                          if (m) setCandModelId(m.id);
                        }}
                        className="w-full bg-slate-950 border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-white"
                      >
                        {visibleCandProviders.map((pr) => {
                          const count = getProviderVisibleCount(pr.id);
                          return (
                            <option key={pr.id} value={pr.id}>
                              {pr.name} ({formatNumber.format(count)})
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        {tr("Model")} — {tr("Visible: {count}", { count: formatNumber.format(candModels.length) })}
                      </label>
                      <select
                        value={candModelId}
                        onChange={(e) => setCandModelId(parseInt(e.target.value, 10))}
                        className="w-full bg-slate-950 border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-white font-mono text-xs"
                        disabled={candModels.length === 0}
                      >
                        {candModels.length === 0 ? (
                          <option value="">{tr("No visible models for this provider")}</option>
                        ) : (
                          candModels.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.display_name || m.provider_model_id}
                            </option>
                          ))
                        )}
                      </select>
                    </div>
                  </>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">{tr("Name")}</label>
                  <input
                    type="text"
                    value={candLabel}
                    onChange={(e) => setCandLabel(e.target.value)}
                    placeholder={tr("Name")}
                    className="w-full bg-slate-950 border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-white text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1 flex items-center justify-between">
                    <span>{tr("Request complexity")}</span>
                    {candComplexityPreset === "custom" && (
                      <span className="text-[10px] text-amber-400 font-mono">{tr("Custom")}</span>
                    )}
                  </label>
                  <div className="space-y-1.5">
                    <select
                      value={candComplexityPreset}
                      onChange={(e) => setCandComplexityPreset(e.target.value)}
                      className="w-full bg-slate-950 border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-white text-xs"
                    >
                      {COMPLEXITY_PRESETS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {tr(p.label)}{p.desc && ` — ${tr(p.desc)}`}
                        </option>
                      ))}
                    </select>

                    {candComplexityPreset === "custom" && (
                      <input
                        type="text"
                        value={candCustomComplexity}
                        onChange={(e) => setCandCustomComplexity(e.target.value)}
                        placeholder={tr("Custom complexity")}
                        className="w-full bg-slate-950 border border-amber-500/40 focus:border-amber-400 rounded-lg px-2.5 py-1.5 text-amber-200 text-xs font-medium placeholder:text-slate-500"
                        autoFocus
                      />
                    )}
                  </div>
                </div>
              </div>

              {/* Candidate Model Parameters: Reasoning Effort & Temperature */}
              {candType === "model" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-2.5 bg-slate-950/40 rounded-xl border border-white/[0.04]">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1 flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-slate-300">
                        <Brain size={12} className="text-purple-400" />
                        <span>{tr("Reasoning Effort (CoT)")}</span>
                      </span>
                      {candThinkingPreset === "custom" && (
                        <span className="text-[10px] text-purple-400 font-mono">{tr("Custom")}</span>
                      )}
                    </label>
                    <div className="space-y-1.5">
                      <select
                        value={candThinkingPreset}
                        onChange={(e) => setCandThinkingPreset(e.target.value)}
                        className="w-full bg-slate-950 border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-white text-xs"
                      >
                        {REASONING_EFFORT_PRESETS.map((p) => (
                          <option key={p.id} value={p.id}>
                            {tr(p.label)} — {tr(p.desc)}
                          </option>
                        ))}
                      </select>
                      {candThinkingPreset === "custom" && (
                        <input
                          type="text"
                          value={candCustomThinking}
                          onChange={(e) => setCandCustomThinking(e.target.value)}
                          placeholder="minimal, maximum, budget:2048"
                          aria-label={tr("Reasoning Effort (CoT)")}
                          className="w-full bg-slate-950 border border-purple-500/40 focus:border-purple-400 rounded-lg px-2.5 py-1.5 text-purple-200 text-xs font-mono placeholder:text-slate-500"
                          autoFocus
                        />
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1 flex items-center gap-1.5 text-slate-300">
                      <Thermometer size={12} className="text-orange-400" />
                      <span>{tr("Temperature Override")}</span>
                    </label>
                    <div className="flex gap-2">
                      <select
                        value={candTempPreset}
                        onChange={(e) => setCandTempPreset(e.target.value)}
                        className="flex-1 bg-slate-950 border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-white text-xs"
                      >
                        {JUDGE_TEMP_PRESETS.map((p) => (
                          <option key={p.id} value={p.id}>
                            {tr(p.label)} — {tr(p.desc)}
                          </option>
                        ))}
                        <option value="custom">{tr("Custom")}</option>
                      </select>
                      {candTempPreset === "custom" && (
                        <input
                          type="number"
                          step="0.05"
                          min="0"
                          max="2"
                          value={candCustomTemp}
                          onChange={(e) => setCandCustomTemp(e.target.value)}
                          placeholder="0.7"
                          className="w-20 bg-slate-950 border border-white/[0.08] rounded-lg px-2 py-1.5 text-white font-mono text-xs"
                        />
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Task Types Tags */}
              <div className="space-y-1.5">
                <label className="block text-[11px] text-slate-400 font-medium">
                  {tr("Task type tags")}
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {TASK_TYPE_PRESETS.map((preset) => {
                    const active = candTaskTypes.includes(preset);
                    return (
                      <button
                        type="button"
                        key={preset}
                        onClick={() => toggleTaskTag(preset)}
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-mono transition-colors cursor-pointer border ${
                          active
                            ? "bg-amber-500/20 text-amber-300 border-amber-500/30"
                            : "bg-slate-950 text-slate-400 border-white/[0.06] hover:bg-slate-800 hover:text-white"
                        }`}
                      >
                        #{preset}
                      </button>
                    );
                  })}
                </div>
                <div className="flex gap-2 pt-1">
                  <input
                    type="text"
                    value={customTagInput}
                    onChange={(e) => setCustomTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddCustomTag();
                      }
                    }}
                    placeholder={tr("Custom tag")}
                    className="flex-1 bg-slate-950 border border-white/[0.08] rounded-lg px-2.5 py-1 text-white text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomTag}
                    className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs"
                  >
                    {tr("Add tag")}
                  </button>
                </div>
              </div>

              {/* Candidate Description for Judge */}
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  {tr("When should the judge select this candidate?")}
                </label>
                <textarea
                  rows={2}
                  value={candDescription}
                  onChange={(e) => setCandDescription(e.target.value)}
                  placeholder={tr("Description (optional)")}
                  className="w-full bg-slate-950 border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-white text-xs"
                />
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={handleAddCandidate}
                  disabled={candType === "model" && (!candModelId || candModels.length === 0)}
                  className="btn-press px-4 py-1.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 rounded-xl font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-md shadow-amber-500/10"
                >
                  <Plus size={14} /> {editingCandidateIndex !== null ? tr("Update candidate") : tr("Add Candidate")}
                </button>
                {editingCandidateIndex !== null && (
                  <button type="button" onClick={handleCancelCandidateEdit} className="btn-press px-3 py-1.5 bg-slate-800 text-slate-200 rounded-xl text-xs">{tr("Cancel candidate edit")}</button>
                )}
              </div>
            </div>
          </div>

          {/* Modal Footer */}
          <div className="flex justify-end gap-2 pt-2 border-t border-white/[0.07]">
            <button
              onClick={() => setIsModalOpen(false)}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-medium"
            >
              {tr("Cancel")}
            </button>
            <button
              onClick={handleSaveProfile}
              className="btn-press px-5 py-2 bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 hover:from-amber-400 hover:to-orange-500 text-white rounded-xl font-semibold shadow-lg shadow-amber-500/20"
            >
              {tr("Save")}
            </button>
          </div>
        </div>
      </Modal>

      {/* Live Test Judge Modal */}
      <Modal
        isOpen={isTestModalOpen}
        onClose={() => setIsTestModalOpen(false)}
        title={tr("Test judge: {name}", { name: testingProfile?.name || "" })}
        maxWidth="lg"
      >
        <div className="space-y-4 text-xs">
          <p className="text-slate-400 text-[11px]">
            {tr("Enter a sample request to see how the judge classifies it and which candidate it selects.")}
          </p>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() =>
                setTestPrompt("Напиши реализацию распределенного алгоритма Paxos на Rust с потокобезопасными очередями.")
              }
              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px]"
            >
              🔥 {tr("Complex code (Rust / Paxos)")}
            </button>
            <button
              type="button"
              onClick={() => setTestPrompt("Привет! Расскажи короткую шутку про программистов.")}
              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px]"
            >
              💬 {tr("Simple chat (greeting / joke)")}
            </button>
            <button
              type="button"
              onClick={() =>
                setTestPrompt("Докажи теорему Ферма для частного случая n=4 с математическими выкладками.")
              }
              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px]"
            >
              📐 {tr("Math and theorems")}
            </button>
            <button
              type="button"
              onClick={() =>
                setTestPrompt("Переведи данный юридический договор с английского на русский язык.")
              }
              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px]"
            >
              🌐 {tr("Text translation")}
            </button>
          </div>

          <div>
            <textarea
              rows={4}
              value={testPrompt}
              onChange={(e) => setTestPrompt(e.target.value)}
              placeholder={tr("Enter test prompt...")}
              className="w-full bg-slate-950 border border-white/[0.09] rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-500 text-xs"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={runTestEvaluation}
              disabled={testingInProgress || !testPrompt.trim()}
              className="btn-press px-4 py-2 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 disabled:opacity-50 text-white rounded-xl font-semibold flex items-center gap-2 cursor-pointer shadow-lg shadow-amber-500/20"
            >
              <Scale size={14} className={testingInProgress ? "animate-spin" : ""} />
              <span>{testingInProgress ? tr("Testing...") : tr("Test judge")}</span>
            </button>
          </div>

          {testError && (
            <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl text-rose-300 text-xs">
              ❌ {tr("Test request error")}: {testError}
            </div>
          )}

          {testResult && (
            <div className="p-4 bg-slate-950/80 border border-amber-500/30 rounded-2xl space-y-3">
              <div className="flex items-center justify-between border-b border-white/[0.06] pb-2">
                <span className="font-bold text-amber-400 text-xs flex items-center gap-1.5">
                  <CheckCircle2 size={14} className="text-emerald-400" /> {tr("Judge verdict")} ({testResult.status})
                </span>
                <span className="text-[11px] font-mono text-slate-400">{tr("{duration} ms", { duration: formatNumber.format(testResult.latency_ms) })}</span>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-slate-400 block text-[11px]">{tr("Selected candidate")}</span>
                  <span className="font-bold text-slate-100 text-sm">{testResult.selected_candidate_label}</span>
                  <div className="text-[11px] font-mono text-indigo-300">{testResult.selected_target}</div>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">{tr("Complexity and task type")}</span>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    {getComplexityBadge(testResult.estimated_complexity)}
                    {testResult.detected_task_type && (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-slate-800 text-slate-300 border border-white/[0.06]">
                        #{testResult.detected_task_type}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {testResult.judge_reasoning && (
                <div className="bg-slate-900/90 p-3 rounded-xl border border-white/[0.05] text-[11px] space-y-1">
                  <span className="font-semibold text-slate-400 uppercase tracking-wider block text-[10px]">
                    {tr("Judge reasoning")}
                  </span>
                  <p className="text-slate-200 italic">{testResult.judge_reasoning}</p>
                </div>
              )}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
};

export default JudgeRoutingPage;
