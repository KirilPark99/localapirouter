import React, { useEffect, useRef, useState } from "react";
import {
  Puzzle,
  RefreshCw,
  Plus,
  Play,
  Trash2,
  Edit2,
  CheckCircle2,
  AlertCircle,
  Network,
  Eye,
  EyeOff,
  FolderCode,
  Layers,
  ChevronRight,
  Shield,
  HelpCircle,
  RotateCcw,
  StickyNote,
  MoreHorizontal,
} from "lucide-react";
import { apiRequest } from "../api/client";
import { Proxy, PeriodQuotaRule, PeriodQuotaUsage, DiscoveredModel } from "../types";
import { QuotaEditor } from "../components/QuotaEditor";
import { credentialQuotaTranslations } from "../i18n/quotaTranslations";
import { Modal } from "../components/Modal";
import { NotesModal } from "../components/NotesModal";
import { StatusBadge } from "../components/StatusBadge";
import { SubscriptionLimitsBadge } from "../components/SubscriptionLimitsBadge";
import { getCountryFlag } from "../utils/country";
import { useI18n } from "../i18n";

interface ModuleField {
  key: string;
  label: string;
  type: "text" | "password" | "textarea" | "number" | "select";
  required: boolean;
  default?: any;
  placeholder?: string;
  description?: string;
  options?: { label: string; value: string }[];
}

interface ModuleDefaultModel {
  id: string;
  name: string;
  context_length?: number;
  max_output_tokens?: number;
  reasoning_effort?: string;
}

interface ModuleManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  author?: string;
  icon?: string;
  auth_type: string;
  fields: ModuleField[];
  default_models: ModuleDefaultModel[];
  folder_path?: string;
}

interface LoadedModule {
  manifest: ModuleManifest;
  status: "ready" | "error";
  error?: string;
  profiles_count: number;
  models_count: number;
  provider_id?: number;
  notes?: string | null;
}

interface ModuleGrouping {
  groups: string[];
  assignments: Record<string, string>;
  revision: number;
}

interface ModuleProfile {
  id: number;
  provider_id: number;
  module_id: string;
  name: string;
  enabled: boolean;
  status: string;
  priority: number;
  weight: number;
  group_name?: string | null;
  rpm_limit?: number | null;
  tpm_limit?: number | null;
  max_concurrency?: number | null;
  quota_rules?: PeriodQuotaRule[];
  proxy_id?: number | null;
  proxy?: {
    id: number;
    name: string;
    scheme: string;
    host: string;
    port: number;
    country?: string;
    country_code?: string;
  } | null;
  fields: Record<string, any>;
  source?: string;
  file_path?: string;
  last_checked_at?: string | null;
  last_success_at?: string | null;
  last_generation_at?: string | null;
  authorization?: string | null;
  service_availability?: string | null;
  generation_availability?: string | null;
  cooldown_until?: string | null;
  cooldown_remaining_seconds?: number;
  model_cooldowns?: Record<string, number> | null;
  reason?: string | null;
  scope?: string | null;
  last_error?: string | null;
  consecutive_failures: number;
  notes?: string | null;
}

interface FreebuffLoginFlow {
  id: string;
  loginUrl: string;
  status: "pending" | "done" | "expired" | "cancelled";
  expiresAt?: string | number | null;
  error?: string;
}

interface OAuthStatus {
  status: "pending" | "authorized" | "error";
  message?: string;
  expires_in: number;
}

interface OAuthSession extends OAuthStatus {
  session_id: string;
  auth_url: string;
  loopback: boolean;
  moduleId: string;
  proxyId: number | null;
  expiresAt: number;
}

export const ModulesPage: React.FC = () => {
  const { language , tr } = useI18n();
  const q = credentialQuotaTranslations[language === "ru" ? "ru" : "en"];
  const [modules, setModules] = useState<LoadedModule[]>([]);
  const [proxies, setProxies] = useState<Proxy[]>([]);
  const [loading, setLoading] = useState(true);
  const [rescanning, setRescanning] = useState(false);
  const [moduleGrouping, setModuleGrouping] = useState<ModuleGrouping>({ groups: [], assignments: {}, revision: 0 });
  const [groupingLoaded, setGroupingLoaded] = useState(false);
  const [groupingSaving, setGroupingSaving] = useState(false);
  const [groupingError, setGroupingError] = useState<string | null>(null);
  const [collapsedModuleGroups, setCollapsedModuleGroups] = useState<Set<string>>(new Set());
  const [groupEditor, setGroupEditor] = useState<{ originalName: string | null; moduleId?: string } | null>(null);
  const [moduleGroupName, setModuleGroupName] = useState("");

  // Active module selected for profile management
  const [selectedModule, setSelectedModule] = useState<LoadedModule | null>(null);
  const [profiles, setProfiles] = useState<ModuleProfile[]>([]);
  const [loadingProfiles, setLoadingProfiles] = useState(false);
  const [profilesError, setProfilesError] = useState<string | null>(null);
  const selectedModuleId = useRef<string | null>(null);
  const profileLoad = useRef(0);

  const selectModule = (mod: LoadedModule | null) => {
    selectedModuleId.current = mod?.manifest.id || null;
    profileLoad.current += 1;
    setSelectedModule(mod);
    setProfiles([]);
    setProfilesError(null);
    setLoadingProfiles(false);
  };

  // Create / Edit Profile Modal
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState<ModuleProfile | null>(null);
  const [formName, setFormName] = useState("");
  const [formProxyId, setFormProxyId] = useState<number | undefined>(undefined);
  const [formPriority, setFormPriority] = useState(1);
  const [formWeight, setFormWeight] = useState(1);
  const [formGroupName, setFormGroupName] = useState("");
  const [formRpm, setFormRpm] = useState("");
  const [formTpm, setFormTpm] = useState("");
  const [formMaxConcurrency, setFormMaxConcurrency] = useState("");
  const [formQuotas, setFormQuotas] = useState<PeriodQuotaRule[]>([]);
  const [quotaUsage, setQuotaUsage] = useState<PeriodQuotaUsage[]>([]);
  const [usageError, setUsageError] = useState("");
  const [quotaModels, setQuotaModels] = useState<DiscoveredModel[]>([]);
  const [catalogError, setCatalogError] = useState(false);
  const [formFields, setFormFields] = useState<Record<string, any>>({});
  const [formProfileNotes, setFormProfileNotes] = useState("");
  const [showPasswordFields, setShowPasswordFields] = useState<Record<string, boolean>>({});
  const [savingProfile, setSavingProfile] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [oauthSession, setOAuthSession] = useState<OAuthSession | null>(null);
  const oauthRef = useRef<OAuthSession | null>(null);
  const oauthGeneration = useRef(0);
  const oauthRequestBusy = useRef(false);
  const [oauthStarting, setOAuthStarting] = useState(false);
  const [oauthCallbackBusy, setOAuthCallbackBusy] = useState(false);
  const [callbackUrl, setCallbackUrl] = useState("");
  const supportsBrowserOAuth = ["agy_cli", "codex_cli", "grok_builder_cli", "qoder"].includes(selectedModule?.manifest.id || "");

  const [freebuffProfile, setFreebuffProfile] = useState<ModuleProfile | null>(null);
  const [freebuffFlow, setFreebuffFlow] = useState<FreebuffLoginFlow | null>(null);
  const [freebuffMessage, setFreebuffMessage] = useState("");
  const [freebuffError, setFreebuffError] = useState("");

  useEffect(() => {
    if (!freebuffProfile || selectedModule?.manifest.id !== "freebuff" || isProfileModalOpen) {
      setFreebuffProfile(null);
      return;
    }
    const profileId = freebuffProfile.id;
    const base = `/api/admin/modules/freebuff/profiles/${profileId}/login`;
    const controller = new AbortController();
    let stopped = false;
    let flow: FreebuffLoginFlow | null = null;
    let timer: ReturnType<typeof setTimeout>;
    let deadline = Date.now() + 600_000;
    let polls = 0;
    setFreebuffFlow(null);
    setFreebuffError("");
    setFreebuffMessage(tr("Getting login link..."));
    const cancel = (id: string) => apiRequest(`${base}/${id}/cancel`, { method: "POST", keepalive: true,
      signal: AbortSignal.timeout(30_000) }).catch((err: Error) => console.warn("Freebuff: не удалось отменить вход", err.message));
    const publish = (result: FreebuffLoginFlow) => {
      const url = new URL(result.loginUrl);
      if (url.protocol !== "https:" || !["freebuff.com", "www.freebuff.com", "codebuff.com", "www.codebuff.com"].includes(url.hostname) ||
          (url.port && url.port !== "443") || url.username || url.password ||
          !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(result.id) ||
          !["pending", "done", "expired", "cancelled"].includes(result.status) ||
          (flow && result.id !== flow.id)) throw new Error(tr("Invalid Freebuff response"));
      flow = result;
      const expiry = typeof result.expiresAt === "number" ? result.expiresAt :
        result.expiresAt ? Number(result.expiresAt) || Date.parse(result.expiresAt) : NaN;
      if (Number.isFinite(expiry)) deadline = Math.min(deadline, expiry);
      setFreebuffFlow(result);
    };
    const request = (path: string, options: RequestInit = {}) => apiRequest<{ flow: FreebuffLoginFlow }>(path, {
      ...options, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]),
    });
    const poll = async () => {
      if (stopped || !flow || (flow.status !== "pending" && flow.status !== "done")) return;
      if (flow.status === "pending" && (Date.now() >= deadline || polls++ >= 200)) {
        void cancel(flow.id);
        setFreebuffFlow({ ...flow, status: "expired" });
        setFreebuffMessage(tr("Login timed out. Get a new link."));
        return;
      }
      try {
        const result = flow.status === "done" ? flow : (await request(`${base}/${flow.id}`)).flow;
        if (stopped) return;
        publish(result);
        if (result.error) setFreebuffMessage(result.error);
        if (result.status === "done") {
          setFreebuffMessage(tr("Logged in. Syncing models..."));
          await apiRequest(`/api/admin/modules/freebuff/profiles/${profileId}/sync-models`, {
            method: "POST", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]),
          });
          if (stopped) return;
          const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]);
          const [nextProfiles, nextModules] = await Promise.all([
            apiRequest<ModuleProfile[]>("/api/admin/modules/freebuff/profiles", { signal }),
            apiRequest<LoadedModule[]>("/api/admin/modules", { signal }),
          ]);
          if (stopped) return;
          setProfiles(nextProfiles);
          setModules(nextModules);
          const updated = nextModules.find(mod => mod.manifest.id === "freebuff");
          if (updated) setSelectedModule(updated);
          setFreebuffMessage(tr("Logged in; models synchronized."));
        } else if (result.status !== "pending") {
          setFreebuffMessage(result.status === "expired" ? tr("Link expired. Get a new link.") : tr("Login cancelled."));
        } else timer = setTimeout(poll, 3000);
      } catch (err: any) {
        if (!stopped) {
          setFreebuffError(err.message || tr("Failed to check login"));
          if (flow?.status === "pending") void cancel(flow.id);
        }
      }
    };
    // Do not abort a mutation before its ID is received: a late start is cancelled below.
    void apiRequest<{ flow: FreebuffLoginFlow }>(base, { method: "POST", signal: AbortSignal.timeout(30_000) }).then(({ flow: result }) => {
      if (stopped) {
        if (/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(result?.id)) void cancel(result.id);
        return;
      }
      publish(result);
      setFreebuffMessage(result.status === "pending" ? tr("Waiting for login in your chosen browser...") :
        result.status === "done" ? tr("Logged in. Syncing models...") :
        result.status === "expired" ? tr("Link expired. Get a new link.") : tr("Login cancelled."));
      if (result.status === "done") void poll();
      else if (result.status === "pending") timer = setTimeout(poll, 3000);
    }).catch((err: any) => { if (!stopped) setFreebuffError(err.message || tr("Failed to start login")); });
    return () => {
      stopped = true;
      clearTimeout(timer);
      controller.abort();
      if (flow?.status === "pending") void cancel(flow.id);
    };
  }, [freebuffProfile?.id, selectedModule?.manifest.id, isProfileModalOpen]);

  const quotaCatalog = {
    models: [...new Set(quotaModels.filter(model => model.provider_id === selectedModule?.provider_id).map(model => model.canonical_slug))].sort(),
    profiles: [],
  };

  useEffect(() => {
    if (!isProfileModalOpen) return;
    let cancelled = false;
    apiRequest<DiscoveredModel[]>("/api/admin/models").then(models => {
      if (!cancelled) setQuotaModels(models);
    }).catch(() => { if (!cancelled) setCatalogError(true); });
    return () => { cancelled = true; };
  }, [isProfileModalOpen, selectedModule?.provider_id]);

  const loadQuotaUsage = async (id: number) => {
    setUsageError("");
    try {
      setQuotaUsage(await apiRequest<PeriodQuotaUsage[]>(`/api/admin/credentials/${id}/usage`));
    } catch (err: any) {
      setUsageError(err.message);
    }
  };

  const updateOAuthSession = (session: OAuthSession | null) => {
    oauthRef.current = session;
    setOAuthSession(session);
  };

  const cancelOAuth = (reportError = false) => {
    oauthGeneration.current += 1;
    const session = oauthRef.current;
    updateOAuthSession(null);
    setOAuthStarting(false);
    setOAuthCallbackBusy(false);
    setCallbackUrl("");
    if (session) {
      void apiRequest(`/api/admin/modules/${session.moduleId}/oauth/${session.session_id}`, {
        method: "DELETE",
        keepalive: true,
      }).catch((err: Error) => {
        if (reportError) setFormError(tr("Failed to cancel OAuth session: {error}", { error: err.message }));
        else console.warn("Не удалось отменить OAuth-сессию:", err.message);
      });
    }
  };

  // Status updates must not cancel the session: only modal/module lifetime does.
  useEffect(() => {
    return () => cancelOAuth();
  }, [isProfileModalOpen, selectedModule?.manifest.id]);

  useEffect(() => {
    const sessionId = oauthSession?.session_id;
    if (!sessionId) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      const session = oauthRef.current;
      if (stopped || session?.session_id !== sessionId || session.status === "error") return;
      if (Date.now() >= session.expiresAt) {
        updateOAuthSession({ ...session, status: "error", message: tr("OAuth session expired. Authorize again.") });
        return;
      }
      if (session.status === "pending" && !oauthRequestBusy.current) {
        oauthRequestBusy.current = true;
        try {
          const status = await apiRequest<OAuthStatus>(`/api/admin/modules/${session.moduleId}/oauth/${sessionId}`);
          if (!stopped && oauthRef.current?.session_id === sessionId) {
            updateOAuthSession({ ...session, ...status });
          }
        } catch (err: any) {
          if (!stopped && oauthRef.current?.session_id === sessionId) {
            updateOAuthSession({ ...session, status: "error", message: err.message || tr("Failed to check authorization") });
          }
        } finally {
          oauthRequestBusy.current = false;
        }
      }
      if (!stopped) timer = setTimeout(poll, 1500);
    };
    timer = setTimeout(poll, 1500);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [oauthSession?.session_id]);

  const handleStartOAuth = async () => {
    if (!selectedModule || !supportsBrowserOAuth || oauthStarting || savingProfile) return;
    cancelOAuth();
    const generation = oauthGeneration.current;
    const moduleId = selectedModule.manifest.id;
    const proxyId = formProxyId ?? null;
    setOAuthStarting(true);
    setFormError(null);
    try {
      const result = await apiRequest<OAuthStatus & { session_id: string; auth_url: string; loopback: boolean }>(
        `/api/admin/modules/${moduleId}/oauth/start`,
        { method: "POST", body: JSON.stringify({ proxy_id: proxyId,
          ...(moduleId === "qoder" ? { cli_path: formFields.cli_path || null } : {}) }) }
      );
      if (generation !== oauthGeneration.current) {
        await apiRequest(`/api/admin/modules/${moduleId}/oauth/${result.session_id}`, { method: "DELETE" });
        return;
      }
      const session = { ...result, moduleId, proxyId, expiresAt: Date.now() + result.expires_in * 1000 };
      updateOAuthSession(session);
      if (new URL(result.auth_url).protocol !== "https:") throw new Error(tr("Invalid authorization link"));
    } catch (err: any) {
      if (generation === oauthGeneration.current) {
        cancelOAuth();
        setFormError(err.message || tr("Failed to start authorization"));
      }
    } finally {
      if (generation === oauthGeneration.current) setOAuthStarting(false);
    }
  };

  const handleOAuthCallback = async () => {
    const session = oauthRef.current;
    if (!session || session.status !== "pending" || !callbackUrl.trim()) return;
    if (oauthRequestBusy.current) {
      setFormError(tr("Authorization check in progress. Submit the URL again in a few seconds."));
      return;
    }
    oauthRequestBusy.current = true;
    setOAuthCallbackBusy(true);
    setFormError(null);
    try {
      const status = await apiRequest<OAuthStatus>(`/api/admin/modules/${session.moduleId}/oauth/${session.session_id}/callback`, {
        method: "POST",
        body: JSON.stringify({ callback_url: callbackUrl.trim() }),
      });
      if (oauthRef.current?.session_id === session.session_id) {
        updateOAuthSession({ ...session, ...status });
        setCallbackUrl("");
      }
    } catch (err: any) {
      if (oauthRef.current?.session_id === session.session_id) setFormError(err.message || tr("Failed to process callback URL"));
    } finally {
      oauthRequestBusy.current = false;
      if (oauthRef.current?.session_id === session.session_id) setOAuthCallbackBusy(false);
    }
  };

  // Test Profile state
  const [testingProfileId, setTestingProfileId] = useState<number | null>(null);
  const [testResult, setTestResult] = useState<{
    profileId: number;
    ok: boolean;
    message: string;
    latency?: number;
    modelsFound?: number;
  } | null>(null);

  // Module Notes modal
  const [notesModalOpen, setNotesModalOpen] = useState(false);
  const [notesModule, setNotesModule] = useState<LoadedModule | null>(null);

  // Profile Notes modal
  const [profileNotesModalOpen, setProfileNotesModalOpen] = useState(false);
  const [selectedProfileForNotes, setSelectedProfileForNotes] = useState<ModuleProfile | null>(null);

  const openNotesModal = (mod: LoadedModule) => {
    setNotesModule(mod);
    setNotesModalOpen(true);
  };

  const handleSaveNotes = async (notes: string) => {
    if (!notesModule) return;
    const trimmed = notes.trim();
    await apiRequest(`/api/admin/modules/${notesModule.manifest.id}/notes`, {
      method: "PUT",
      body: JSON.stringify({ notes: trimmed }),
    });
    setModules((prev) =>
      prev.map((m) =>
        m.manifest.id === notesModule.manifest.id ? { ...m, notes: trimmed || null } : m
      )
    );
    setSelectedModule(current => current?.manifest.id === notesModule.manifest.id
      ? { ...current, notes: trimmed || null } : current);
  };

  const handleClearNotes = async () => {
    if (!notesModule) return;
    await apiRequest(`/api/admin/modules/${notesModule.manifest.id}/notes`, {
      method: "PUT",
      body: JSON.stringify({ notes: "" }),
    });
    setModules((prev) =>
      prev.map((m) =>
        m.manifest.id === notesModule.manifest.id ? { ...m, notes: null } : m
      )
    );
    setSelectedModule(current => current?.manifest.id === notesModule.manifest.id
      ? { ...current, notes: null } : current);
  };

  const openProfileNotesModal = (p: ModuleProfile) => {
    setSelectedProfileForNotes(p);
    setProfileNotesModalOpen(true);
  };

  const handleSaveProfileNotes = async (notes: string) => {
    if (!selectedProfileForNotes || !selectedModule) return;
    const trimmed = notes.trim();
    await apiRequest(`/api/admin/modules/${selectedModule.manifest.id}/profiles/${selectedProfileForNotes.id}/notes`, {
      method: "PUT",
      body: JSON.stringify({ notes: trimmed }),
    });
    setProfiles((prev) =>
      prev.map((p) =>
        p.id === selectedProfileForNotes.id ? { ...p, notes: trimmed || null } : p
      )
    );
    setSelectedProfileForNotes((prev) => (prev ? { ...prev, notes: trimmed || null } : null));
    if (editingProfile && editingProfile.id === selectedProfileForNotes.id) {
      setEditingProfile({ ...editingProfile, notes: trimmed || null });
      setFormProfileNotes(trimmed);
    }
  };

  const handleClearProfileNotes = async () => {
    if (!selectedProfileForNotes || !selectedModule) return;
    await apiRequest(`/api/admin/modules/${selectedModule.manifest.id}/profiles/${selectedProfileForNotes.id}/notes`, {
      method: "PUT",
      body: JSON.stringify({ notes: "" }),
    });
    setProfiles((prev) =>
      prev.map((p) =>
        p.id === selectedProfileForNotes.id ? { ...p, notes: null } : p
      )
    );
    setSelectedProfileForNotes((prev) => (prev ? { ...prev, notes: null } : null));
    if (editingProfile && editingProfile.id === selectedProfileForNotes.id) {
      setEditingProfile({ ...editingProfile, notes: null });
      setFormProfileNotes("");
    }
  };

  const fetchModuleGroups = async () => {
    try {
      setModuleGrouping(await apiRequest<ModuleGrouping>("/api/admin/modules/groups"));
      setGroupingLoaded(true);
      setGroupingError(null);
    } catch (err: any) {
      setGroupingLoaded(false);
      setGroupingError(err.message || tr("Failed to load module groups"));
    }
  };

  const saveModuleGrouping = async (next: ModuleGrouping) => {
    if (!groupingLoaded || groupingSaving) return false;
    setGroupingSaving(true);
    setGroupingError(null);
    try {
      const saved = await apiRequest<ModuleGrouping>("/api/admin/modules/groups", {
        method: "PUT", body: JSON.stringify(next),
      });
      setModuleGrouping(saved);
      return true;
    } catch (err: any) {
      setGroupingError(err.message || tr("Failed to save module groups"));
      return false;
    } finally {
      setGroupingSaving(false);
    }
  };

  const openModuleGroupEditor = (originalName: string | null, moduleId?: string) => {
    setModuleGroupName(originalName || "");
    setGroupEditor({ originalName, moduleId });
    setGroupingError(null);
  };

  const handleSaveModuleGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupEditor || !groupingLoaded || groupingSaving) return;
    if (groupEditor.originalName !== null && !moduleGrouping.groups.includes(groupEditor.originalName)) {
      setGroupingError(tr("Group changed or deleted. Close this dialog and select it again."));
      return;
    }
    const name = moduleGroupName.trim();
    if (!name || name.length > 100 || name.toLocaleLowerCase() === "без группы" ||
        moduleGrouping.groups.some(group => group === name && group !== groupEditor.originalName)) {
      setGroupingError(tr("Use a unique group name (1–100 characters), other than “Без группы”."));
      return;
    }
    const assignments = Object.fromEntries(Object.entries(moduleGrouping.assignments).map(([id, group]) =>
      [id, groupEditor.originalName !== null && group === groupEditor.originalName ? name : group]));
    if (groupEditor.moduleId) assignments[groupEditor.moduleId] = name;
    const groups = groupEditor.originalName === null ? [...moduleGrouping.groups, name] :
      moduleGrouping.groups.map(group => group === groupEditor.originalName ? name : group);
    if (await saveModuleGrouping({ ...moduleGrouping, groups, assignments })) setGroupEditor(null);
  };

  const handleDeleteModuleGroup = async (name: string) => {
    if (!groupingLoaded || groupingSaving || !window.confirm(tr("Delete group “{name}”? Modules move to the ungrouped section; modules and profiles are not deleted.", { name }))) return;
    await saveModuleGrouping({ ...moduleGrouping,
      groups: moduleGrouping.groups.filter(group => group !== name),
      assignments: Object.fromEntries(Object.entries(moduleGrouping.assignments).filter(([, group]) => group !== name)),
    });
  };

  const handleMoveModuleGroup = async (moduleId: string, name: string) => {
    const assignments = { ...moduleGrouping.assignments };
    if (name) assignments[moduleId] = name;
    else delete assignments[moduleId];
    await saveModuleGrouping({ ...moduleGrouping, assignments });
  };

  const fetchModules = async () => {
    try {
      const data = await apiRequest<LoadedModule[]>("/api/admin/modules");
      setModules(data || []);
      setSelectedModule(current => current
        ? (data || []).find((m) => m.manifest.id === current.manifest.id) || current
        : null);
    } catch (err) {
      console.error("Failed to load modules:", err);
    }
  };

  const fetchProxies = async () => {
    try {
      const data = await apiRequest<Proxy[]>("/api/admin/proxies");
      setProxies(data || []);
    } catch (err) {
      console.error("Failed to load proxies:", err);
    }
  };

  const fetchProfiles = async (moduleId: string) => {
    if (selectedModuleId.current !== moduleId) return;
    const request = ++profileLoad.current;
    setProfiles([]);
    setProfilesError(null);
    setLoadingProfiles(true);
    try {
      const data = await apiRequest<ModuleProfile[]>(`/api/admin/modules/${moduleId}/profiles`);
      if (request === profileLoad.current && selectedModuleId.current === moduleId) setProfiles(data || []);
    } catch (err: any) {
      if (request === profileLoad.current && selectedModuleId.current === moduleId) setProfilesError(err.message || tr("Failed to load module profiles"));
    } finally {
      if (request === profileLoad.current && selectedModuleId.current === moduleId) setLoadingProfiles(false);
    }
  };

  useEffect(() => {
    const init = async () => {
      setLoading(true);
      await Promise.all([fetchModules(), fetchProxies(), fetchModuleGroups()]);
      setLoading(false);
    };
    init();
  }, []);

  const handleRescan = async () => {
    setRescanning(true);
    try {
      await apiRequest("/api/admin/modules/reload", { method: "POST" });
      await Promise.all([fetchModules(), fetchModuleGroups()]);
      if (selectedModule) {
        await fetchProfiles(selectedModule.manifest.id);
      }
    } catch (err: any) {
      alert(tr("Error rescanning modules: {error}", { error: err.message }));
    } finally {
      setRescanning(false);
    }
  };

  const openProfileDrawer = (mod: LoadedModule) => {
    selectModule(mod);
    fetchProfiles(mod.manifest.id);
  };

  const closeProfileModal = () => {
    if (savingProfile) return;
    cancelOAuth();
    setIsProfileModalOpen(false);
    if (!editingProfile) selectModule(null);
  };

  const openCreateModal = (mod: LoadedModule) => {
    cancelOAuth();
    selectModule(mod);
    setEditingProfile(null);
    setFormName(`${mod.manifest.name} Profile`);
    setFormProxyId(undefined);
    setFormPriority(1);
    setFormWeight(1);
    setFormGroupName("");
    setFormRpm("");
    setFormTpm("");
    setFormMaxConcurrency("");
    setFormQuotas([]);
    setQuotaUsage([]);
    setUsageError("");
    setQuotaModels([]);
    setCatalogError(false);
    setShowPasswordFields({});
    setFormProfileNotes("");
    const initialFields: Record<string, any> = {};
    for (const f of mod.manifest.fields) {
      initialFields[f.key] = f.default !== undefined ? f.default : "";
    }
    setFormFields(initialFields);
    setFormError(null);
    setIsProfileModalOpen(true);
  };

  const openEditModal = (profile: ModuleProfile) => {
    if (!selectedModule) return;
    cancelOAuth();
    setEditingProfile(profile);
    setFormName(profile.name);
    setFormProxyId(profile.proxy_id || undefined);
    setFormPriority(profile.priority);
    setFormWeight(profile.weight);
    setFormGroupName(profile.group_name ?? "");
    setFormRpm(profile.rpm_limit?.toString() ?? "");
    setFormTpm(profile.tpm_limit?.toString() ?? "");
    setFormMaxConcurrency(profile.max_concurrency?.toString() ?? "");
    setFormQuotas((profile.quota_rules || []).map(rule => ({ ...rule })));
    setQuotaUsage([]);
    setUsageError("");
    setQuotaModels([]);
    setCatalogError(false);
    setShowPasswordFields({});
    void loadQuotaUsage(profile.id);
    setFormProfileNotes(profile.notes || "");
    setFormFields({ ...(profile.fields || {}) });
    setFormError(null);
    setIsProfileModalOpen(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedModule || savingProfile || oauthStarting) return;
    const session = oauthRef.current;
    if (session && (session.status !== "authorized" || Date.now() >= session.expiresAt)) {
      setFormError(tr("Complete browser authorization or cancel it to enter credentials manually."));
      return;
    }
    setSavingProfile(true);
    setFormError(null);

    try {
      const finalNotes = formProfileNotes.trim() || null;
      const settings = {
        group_name: formGroupName.trim() || null,
        rpm_limit: formRpm === "" ? null : Number(formRpm),
        tpm_limit: formTpm === "" ? null : Number(formTpm),
        max_concurrency: formMaxConcurrency === "" ? null : Number(formMaxConcurrency),
        quota_rules: formQuotas,
      };
      // Text controls display JSON, but untouched and edited structured fields retain JSON types.
      const finalFields = Object.fromEntries(Object.entries(formFields).filter(([key]) => !session ||
        (selectedModule.manifest.fields.some(field => field.key === key && field.type !== "password") &&
          !["auth_json", "access_token", "refresh_token", "id_token"].includes(key))).map(([key, value]) => {
        const spec = selectedModule.manifest.fields.find(field => field.key === key);
        const initial = editingProfile && key in editingProfile.fields ? editingProfile.fields[key] : spec?.default;
        if (spec?.type === "number") {
          value = value === "" ? (spec.default ?? null) : Number(value);
          if (value !== null && !Number.isFinite(value)) throw new Error(tr("Invalid number in field {field}", { field: key }));
        } else if (typeof value === "string" && initial !== undefined && typeof initial !== "string") {
          try { value = JSON.parse(value); }
          catch { throw new Error(tr("Invalid JSON in field {field}", { field: key })); }
        }
        return [key, value];
      }).filter(([key, value]) => !editingProfile || session ||
        JSON.stringify(value) !== JSON.stringify(editingProfile.fields[key])));
      if (session) {
        if (session.proxyId !== (formProxyId ?? null)) throw new Error(tr("Proxy changed. Restart authorization."));
        const fields = finalFields;
        await apiRequest(`/api/admin/modules/${session.moduleId}/oauth/${session.session_id}/save`, {
          method: "POST",
          body: JSON.stringify({
            ...settings,
            profile_id: editingProfile?.id ?? null,
            name: formName,
            proxy_id: session.proxyId,
            priority: formPriority,
            weight: formWeight,
            fields,
            notes: finalNotes,
          }),
        });
        updateOAuthSession(null);
        setCallbackUrl("");
      } else if (editingProfile) {
        // Update
        await apiRequest(`/api/admin/modules/${selectedModule.manifest.id}/profiles/${editingProfile.id}`, {
          method: "PUT",
          body: JSON.stringify({
            name: formName,
            proxy_id: formProxyId || null,
            priority: formPriority,
            weight: formWeight,
            ...settings,
            fields: finalFields,
            notes: finalNotes,
          }),
        });
      } else {
        // Create
        await apiRequest(`/api/admin/modules/${selectedModule.manifest.id}/profiles`, {
          method: "POST",
          body: JSON.stringify({
            name: formName,
            proxy_id: formProxyId || null,
            priority: formPriority,
            weight: formWeight,
            ...settings,
            fields: finalFields,
            notes: finalNotes,
          }),
        });
      }

      setIsProfileModalOpen(false);
      await fetchProfiles(selectedModule.manifest.id);
      await fetchModules();
    } catch (err: any) {
      setFormError(err.message || tr("Failed to save profile"));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleDeleteProfile = async (profileId: number) => {
    if (!selectedModule) return;
    if (!window.confirm(tr("Delete this module profile?"))) return;
    try {
      await apiRequest(`/api/admin/modules/${selectedModule.manifest.id}/profiles/${profileId}`, {
        method: "DELETE",
      });
      await fetchProfiles(selectedModule.manifest.id);
      await fetchModules();
    } catch (err: any) {
      alert(tr("Failed to delete profile: {error}", { error: err.message }));
    }
  };

  const handleTestProfile = async (profileId: number) => {
    if (!selectedModule) return;
    setTestingProfileId(profileId);
    setTestResult(null);

    try {
      const res = await apiRequest<{
        success: boolean;
        message: string;
        latency_ms?: number;
        models_count?: number;
      }>(`/api/admin/modules/${selectedModule.manifest.id}/profiles/${profileId}/test`, {
        method: "POST",
      });

      setTestResult({
        profileId,
        ok: res.success,
        message: res.message || (res.success ? tr("Connection successful") : tr("Validation failed")),
        latency: res.latency_ms,
        modelsFound: res.models_count,
      });

      window.dispatchEvent(new CustomEvent("myairouter:profile-tested", { detail: profileId }));
      await fetchProfiles(selectedModule.manifest.id);
    } catch (err: any) {
      setTestResult({
        profileId,
        ok: false,
        message: err.message || tr("Test request error"),
      });
    } finally {
      setTestingProfileId(null);
    }
  };

  const handleSyncModels = async (profileId: number) => {
    if (!selectedModule) return;
    try {
      const res = await apiRequest<{
        success: boolean;
        models_discovered?: number;
      }>(`/api/admin/modules/${selectedModule.manifest.id}/profiles/${profileId}/sync-models`, {
        method: "POST",
      });
      alert(tr("Models synchronized: {count} discovered.", { count: res.models_discovered || 0 }));
      await fetchModules();
    } catch (err: any) {
      alert(tr("Failed to sync models: {error}", { error: err.message }));
    }
  };

  const handleExportProfile = async (profileId: number) => {
    if (!selectedModule) return;
    if (!window.confirm(tr("Create server-side JSON in profiles/? It contains plaintext secrets, not an encrypted backup or full SQLite snapshot."))) return;
    try {
      const res = await apiRequest<{ success: boolean; relative_path: string }>(
        `/api/admin/modules/${selectedModule.manifest.id}/profiles/${profileId}/export`,
        { method: "POST" }
      );
      if (res && res.success) {
        alert(tr("Profile JSON created on server: profiles/{path}. Secrets are not encrypted. .gitignore excludes normal Git adds but does not protect the file. This is not a downloaded backup or SQLite snapshot.", { path: res.relative_path }));
        await fetchProfiles(selectedModule.manifest.id);
      }
    } catch (err: any) {
      alert(tr("Export failed: {error}", { error: err.message }));
    }
  };

  const moduleGroups = [...moduleGrouping.groups].sort((a, b) => a.localeCompare(b)).concat("").map(name => ({
    name,
    modules: modules.filter(mod => (Object.hasOwn(moduleGrouping.assignments, mod.manifest.id) ? moduleGrouping.assignments[mod.manifest.id] : "") === name),
  }));

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-white/[0.06]">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 shadow-sm">
              <Puzzle size={19} />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-100 tracking-tight flex items-center gap-2">
                <span>{tr("Provider modules")}</span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 font-mono font-medium">
                  {tr("Custom Modules")}
                </span>
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">
                {tr("Custom adapters and extensions (OAuth, web sessions, reverse proxies). Modules live in backend/modules/.")}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button type="button" onClick={() => openModuleGroupEditor(null)} disabled={!groupingLoaded || groupingSaving}
            className="btn-press flex items-center gap-1.5 px-3 py-2 bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 rounded-xl text-xs disabled:opacity-50">
            <Plus size={13} /> {tr("Create group")}
          </button>
          <button
            onClick={handleRescan}
            disabled={rescanning}
            className="btn-press flex items-center gap-1.5 px-3.5 py-2 bg-slate-900/80 hover:bg-slate-800 text-slate-200 border border-white/[0.08] rounded-xl text-xs font-medium transition-all shadow-xs disabled:opacity-50"
          >
            <RefreshCw size={13} className={rescanning ? "animate-spin text-indigo-400" : "text-slate-400"} />
            <span>{rescanning ? tr("Scanning...") : tr("Scan modules")}</span>
          </button>
        </div>
      </div>

      {groupingError && !groupEditor && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-xs text-rose-300">
          {groupingError}
          <button type="button" onClick={fetchModuleGroups} disabled={groupingSaving} className="underline disabled:opacity-50">{tr("Reload groups")}</button>
        </div>
      )}

      {/* Main Content Area */}
      {loading ? (
        <div className="p-12 text-center text-slate-500 text-xs">{tr("Loading installed modules...")}</div>
      ) : modules.length === 0 && moduleGrouping.groups.length === 0 ? (
        /* Empty State */
        <div className="bg-slate-900/40 border border-white/[0.06] rounded-2xl p-8 text-center max-w-2xl mx-auto shadow-xl">
          <div className="w-14 h-14 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 mx-auto mb-4">
            <FolderCode size={28} />
          </div>
          <h3 className="text-base font-semibold text-slate-200">{tr("No custom modules found")}</h3>
          <p className="text-xs text-slate-400 mt-1.5 leading-relaxed max-w-lg mx-auto">
            {tr("Add custom providers (Codex OAuth, web-chat sessions, third-party bridges) by creating a folder in backend/modules/.")}
          </p>

          <div className="mt-6 text-left bg-slate-950/80 border border-white/[0.06] rounded-xl p-4 text-xs font-mono text-slate-300 space-y-2">
            <div className="text-slate-500 font-sans text-[11px] font-semibold uppercase tracking-wider">
              {tr("Quick start from template:")}
            </div>
            <div className="text-indigo-400 bg-slate-900/80 p-2.5 rounded-lg border border-indigo-500/10 select-all overflow-x-auto">
              cp -r backend/modules/_template backend/modules/my_module
            </div>
            <p className="font-sans text-[11px] text-slate-400 pt-1">
              {tr("Edit manifest.json and handler.py in the new folder, then click “Scan modules”.")}
            </p>
          </div>

          <div className="mt-6">
            <button
              onClick={handleRescan}
              disabled={rescanning}
              className="btn-press inline-flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white rounded-xl text-xs font-semibold shadow-md shadow-indigo-600/20 transition-all"
            >
              <RefreshCw size={13} className={rescanning ? "animate-spin" : ""} />
              <span>{tr("Scan module folder")}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {moduleGroups.map(group => (
            <section key={group.name} aria-label={tr("Module group: {name}", { name: group.name || tr("No group") })} className="bg-slate-900/20 border border-white/[0.06] rounded-2xl p-3 space-y-3">
              <div className="flex items-center gap-2">
                <button type="button" aria-expanded={!collapsedModuleGroups.has(group.name)}
                  onClick={() => setCollapsedModuleGroups(prev => { const next = new Set(prev); if (next.has(group.name)) next.delete(group.name); else next.add(group.name); return next; })}
                  className="flex-1 min-w-0 flex items-center gap-2 text-left text-sm font-semibold text-slate-200">
                  <ChevronRight size={14} className={`shrink-0 ${collapsedModuleGroups.has(group.name) ? "" : "rotate-90"}`} />
                  <FolderCode size={16} className="shrink-0 text-indigo-400" />
                  <span className="truncate" title={group.name || tr("No group")}>{group.name || tr("No group")}</span>
                  <span className="text-xs text-slate-500">({group.modules.length})</span>
                </button>
                {group.name && (
                  <details className="relative">
                    <summary aria-label={tr("Group actions: {name}", { name: group.name })} className="list-none cursor-pointer p-2 rounded-lg hover:bg-slate-800 text-slate-400"><MoreHorizontal size={16} /></summary>
                    <div className="absolute end-0 top-full z-20 w-48 bg-slate-900 border border-white/10 rounded-xl p-1 shadow-xl text-xs">
                      <button type="button" disabled={!groupingLoaded || groupingSaving} onClick={() => openModuleGroupEditor(group.name)} className="block w-full text-left px-3 py-2 rounded-lg hover:bg-slate-800 disabled:opacity-50">{tr("Rename group")}</button>
                      <button type="button" disabled={!groupingLoaded || groupingSaving} onClick={() => handleDeleteModuleGroup(group.name)} className="block w-full text-left px-3 py-2 rounded-lg hover:bg-slate-800 text-rose-300 disabled:opacity-50">{tr("Delete group")}</button>
                    </div>
                  </details>
                )}
              </div>
              {!collapsedModuleGroups.has(group.name) && (group.modules.length === 0 ? <p className="text-xs text-slate-500">{tr("This group has no modules yet.")}</p> : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {group.modules.map((mod) => (
            <div
              key={mod.manifest.id}
              className="bg-slate-900/50 backdrop-blur-md border border-white/[0.08] hover:border-indigo-500/30 rounded-2xl p-5 flex flex-col justify-between transition-all group shadow-sm hover:shadow-indigo-500/5"
            >
              <div>
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 shadow-xs">
                      <Puzzle size={20} />
                    </div>
                    <div>
                      <h3 className="font-semibold text-slate-100 text-sm group-hover:text-indigo-300 transition-colors">
                        {mod.manifest.name}
                      </h3>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="text-[10px] font-mono text-slate-400 bg-slate-950 px-1.5 py-0.5 rounded border border-white/[0.06]">
                          v{mod.manifest.version}
                        </span>
                        {mod.manifest.author && (
                          <span className="text-[10px] text-slate-500 font-sans">
                            {tr("By {author}", { author: mod.manifest.author })}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <details className="relative">
                      <summary aria-label={tr("Module actions: {name}", { name: mod.manifest.name })} className="list-none cursor-pointer p-1.5 rounded-lg hover:bg-slate-800 text-slate-400"><MoreHorizontal size={16} /></summary>
                      <div className="absolute end-0 top-full z-20 w-56 max-w-[80vw] bg-slate-900 border border-white/10 rounded-xl p-3 shadow-xl text-xs space-y-2">
                        <label htmlFor={`module-group-${mod.manifest.id}`} className="block text-slate-300">{tr("Module group")}</label>
                        <select id={`module-group-${mod.manifest.id}`} value={group.name} disabled={!groupingLoaded || groupingSaving}
                          onChange={e => handleMoveModuleGroup(mod.manifest.id, e.target.value)} className="w-full min-w-0 px-2 py-1.5 rounded-lg bg-slate-950 border border-white/10 text-slate-200">
                          <option value="">{tr("No group")}</option>
                          {moduleGrouping.groups.map(name => <option key={name} value={name}>{name}</option>)}
                        </select>
                        <button type="button" onClick={() => openModuleGroupEditor(null, mod.manifest.id)} disabled={!groupingLoaded || groupingSaving} className="text-indigo-300 underline disabled:opacity-50">{tr("Create group")}</button>
                      </div>
                    </details>
                  {mod.status === "ready" ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      {tr("Active")}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-rose-500/10 text-rose-400 border border-rose-500/20" title={mod.error}>
                      <AlertCircle size={10} />
                      {tr("Error")}
                    </span>
                  )}
                  </div>
                </div>

                <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed mb-3">
                  {mod.manifest.description || tr("External integration module.")}
                </p>

                {/* Notes Snippet on Card */}
                {mod.notes && (
                  <div
                    onClick={() => openNotesModal(mod)}
                    className="mb-3 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-200/90 cursor-pointer hover:bg-amber-500/15 transition-all group/note"
                    title={tr("Click to view or edit note")}
                  >
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-400 mb-0.5">
                      <StickyNote size={12} className="group-hover/note:scale-110 transition-transform" />
                      <span>{tr("Note")}</span>
                    </div>
                    <p className="line-clamp-2 text-[11px] text-amber-100/80 whitespace-pre-wrap">
                      {mod.notes}
                    </p>
                  </div>
                )}

                {mod.error && (
                  <div className="mb-4 p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-[11px] text-rose-300 font-mono break-all">
                    {mod.error}
                  </div>
                )}

                {/* Metrics Badges */}
                <div className="flex items-center gap-2 mb-4 text-xs">
                  <div className="flex-1 bg-slate-950/60 rounded-xl p-2 border border-white/[0.04] text-center">
                    <div className="text-[10px] uppercase font-semibold text-slate-500 tracking-wider">{tr("Profiles")}</div>
                    <div className="text-sm font-bold text-slate-200 mt-0.5 font-mono">{mod.profiles_count}</div>
                  </div>
                  <div className="flex-1 bg-slate-950/60 rounded-xl p-2 border border-white/[0.04] text-center">
                    <div className="text-[10px] uppercase font-semibold text-slate-500 tracking-wider">{tr("Models")}</div>
                    <div className="text-sm font-bold text-slate-200 mt-0.5 font-mono">{mod.models_count}</div>
                  </div>
                </div>
              </div>

              {/* Actions Footer */}
              <div className="flex items-center gap-2 pt-3 border-t border-white/[0.06]">
                <button
                  onClick={() => openProfileDrawer(mod)}
                  className="flex-1 btn-press flex items-center justify-center gap-1.5 px-3 py-2 bg-slate-800/80 hover:bg-slate-800 text-slate-200 rounded-xl text-xs font-medium border border-white/[0.06] transition-all"
                >
                  <Layers size={13} className="text-indigo-400" />
                  <span>{tr("Profiles ({count})", { count: mod.profiles_count })}</span>
                </button>
                <button
                  onClick={() => openNotesModal(mod)}
                  className={`btn-press flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl text-xs font-medium border transition-all cursor-pointer ${
                    mod.notes
                      ? "bg-amber-500/15 text-amber-300 border-amber-500/30 hover:bg-amber-500/25"
                      : "bg-slate-800/80 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border-white/[0.06]"
                  }`}
                  title={mod.notes ? tr("Edit note") : tr("Add note")}
                >
                  <StickyNote size={13} className={mod.notes ? "text-amber-400" : "text-slate-400"} />
                  <span>{mod.notes ? tr("Note") : tr("Add note")}</span>
                </button>
                <button
                  onClick={() => openCreateModal(mod)}
                  disabled={mod.status !== "ready"}
                  className="btn-press flex items-center justify-center gap-1 px-3 py-2 bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 rounded-xl text-xs font-medium transition-all disabled:opacity-40"
                  title={tr("Add profile for this module")}
                >
                  <Plus size={14} />
                  <span>{tr("Profile")}</span>
                </button>
              </div>
            </div>
          ))}
                </div>
              ))}
            </section>
          ))}
        </div>
      )}

      <Modal isOpen={!!groupEditor} onClose={() => { if (!groupingSaving) setGroupEditor(null); }} title={groupEditor?.originalName === null ? tr("Create module group") : tr("Rename module group")} maxWidth="sm">
        <form onSubmit={handleSaveModuleGroup} className="space-y-3">
          <p className="text-xs text-slate-400">{tr("Groups organize modules, not their profiles.")}</p>
          <label htmlFor="module-group-name" className="block text-xs text-slate-300">{tr("Group name")}</label>
          <input id="module-group-name" type="text" required maxLength={100} autoFocus value={moduleGroupName} onChange={e => setModuleGroupName(e.target.value)} disabled={groupingSaving}
            placeholder={tr("e.g. Web or OAuth")} className="w-full px-3 py-2 bg-slate-950 border border-white/10 rounded-xl text-sm text-slate-200" />
          {groupingError && <div role="alert" className="text-xs text-rose-300">{groupingError} <button type="button" onClick={fetchModuleGroups} disabled={groupingSaving} className="underline">{tr("Reload groups")}</button></div>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setGroupEditor(null)} disabled={groupingSaving} className="px-3 py-2 rounded-xl bg-slate-800 text-xs disabled:opacity-50">{tr("Cancel")}</button>
            <button type="submit" disabled={!groupingLoaded || groupingSaving} className="px-3 py-2 rounded-xl bg-indigo-600 text-xs text-white disabled:opacity-50">{groupingSaving ? tr("Saving...") : tr("Save")}</button>
          </div>
        </form>
      </Modal>

      {/* Profiles Drawer Modal */}
      {selectedModule && (
        <Modal
          isOpen={!isProfileModalOpen && !freebuffProfile && !!selectedModule}
          onClose={() => selectModule(null)}
          title={tr("Module profiles: {name}", { name: selectedModule.manifest.name })}
          maxWidth="2xl"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.06]">
              <div>
                <p className="text-xs text-slate-400">
                  {tr("Accounts and sessions for module {module}. Each profile can use its own proxy.", { module: selectedModule.manifest.id })}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openNotesModal(selectedModule)}
                  className={`btn-press flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition-all cursor-pointer ${
                    selectedModule.notes
                      ? "bg-amber-500/15 text-amber-300 border-amber-500/30 hover:bg-amber-500/25"
                      : "bg-slate-800/80 hover:bg-slate-800 text-slate-300 border-white/[0.08]"
                  }`}
                  title={tr("Module note")}
                >
                  <StickyNote size={13} className={selectedModule.notes ? "text-amber-400" : "text-slate-400"} />
                  <span>{selectedModule.notes ? tr("Note") : tr("Add note")}</span>
                </button>
                <button
                  onClick={() => openCreateModal(selectedModule)}
                  className="btn-press flex items-center gap-1 px-3 py-1.5 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white rounded-xl text-xs font-semibold shadow-xs transition-all"
                >
                  <Plus size={13} />
                  <span>{tr("New profile")}</span>
                </button>
              </div>
            </div>

            {/* Git Isolation Notice */}
            <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-xs text-indigo-300 flex items-start gap-2.5">
              <Shield size={16} className="shrink-0 mt-0.5 text-indigo-400" />
              <div className="leading-relaxed">
                {tr("Three different formats: profile export writes plaintext secrets to profiles/ on the server without downloading. Git exclusion is not encryption. Configuration export on the API keys page downloads an encrypted backup of providers, keys and selected proxies. Full recovery of all tables requires a separate SQLite snapshot.")}
              </div>
            </div>

            {loadingProfiles ? (
              <div className="p-8 text-center text-slate-500 text-xs">{tr("Loading profiles...")}</div>
            ) : profilesError ? (
              <div role="alert" className="p-3 rounded-xl bg-rose-500/10 text-xs text-rose-300 space-y-2">
                <p>{profilesError}</p>
                <button type="button" onClick={() => fetchProfiles(selectedModule.manifest.id)} className="btn-press px-3 py-1.5 bg-slate-800 rounded-lg">{tr("Retry")}</button>
              </div>
            ) : profiles.length === 0 ? (
              <div className="p-8 text-center border border-dashed border-white/[0.08] rounded-xl text-xs text-slate-400">
                {tr("No profiles yet. Add one above or place a file in profiles/{module}/.", { module: selectedModule.manifest.id })}
              </div>
            ) : (
              <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
                {profiles.map((p) => {
                  const isTesting = testingProfileId === p.id;
                  const res = testResult && testResult.profileId === p.id ? testResult : null;

                  return (
                    <div
                      key={p.id}
                      className="bg-slate-950/70 border border-white/[0.08] hover:border-white/[0.12] rounded-xl p-4 transition-all"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="space-y-2 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-slate-100 text-sm break-words">{p.name}</span>
                            <StatusBadge status={p.status} />
                            {p.source === "file" ? (
                              <span
                                className="text-[10px] px-2 py-0.5 rounded-full bg-sky-500/10 text-sky-400 border border-sky-500/20 flex items-center gap-1 font-mono"
                                title={tr("File: {path}", { path: `profiles/${p.file_path || ""}` })}
                              >
                                <FolderCode size={10} />
                                <span>{p.file_path || tr("File")}</span>
                              </span>
                            ) : (
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800/80 text-slate-400 border border-white/[0.06]">
                                UI
                              </span>
                            )}
                            {!p.enabled && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
                                {tr("Disabled")}
                              </span>
                            )}
                          </div>

                          <div className="text-[11px] text-slate-400 space-y-1">
                            <div className="flex flex-wrap gap-1.5">
                              {[
                                [tr("Authorization"), p.authorization],
                                [tr("Service"), p.service_availability],
                                [tr("Generation"), p.generation_availability],
                              ].map(([label, val]) => {
                                const tone = !val ? "border-white/10 text-slate-400 bg-white/[0.02]"
                                  : val === "authorized" || val === "available" ? "border-emerald-500/20 text-emerald-300 bg-emerald-500/[0.06]"
                                  : val === "invalid" ? "border-rose-500/25 text-rose-300 bg-rose-500/[0.06]"
                                  : "border-amber-500/25 text-amber-300 bg-amber-500/[0.06]";
                                return (
                                  <span key={label} className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] ${tone}`}>
                                    <span className="text-slate-400">{label}:</span><span>{val ? tr(val) : "—"}</span>
                                  </span>
                                );
                              })}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {tr("Last generation")}: <span className="text-slate-300">{p.last_generation_at ? new Date(p.last_generation_at).toLocaleString() : tr("unknown")}</span>
                            </div>
                            {p.cooldown_until && <span className="block text-amber-300">{tr("limited until")} {new Date(p.cooldown_until).toLocaleString()}{p.cooldown_remaining_seconds ? ` (${p.cooldown_remaining_seconds}s)` : ""}</span>}
                            {(p.reason || p.scope) && <span className="block text-slate-400">{p.reason ? tr(p.reason) : ""}{p.scope ? ` · ${tr("Scope")}: ${p.scope}` : ""}</span>}
                            {p.model_cooldowns && Object.keys(p.model_cooldowns).length > 0 && (
                              <span className="block text-amber-200/80">{tr("Model cooldowns ({count})", { count: Object.keys(p.model_cooldowns).length })}</span>
                            )}
                          </div>
                          <div className="block"><SubscriptionLimitsBadge credentialId={p.id} moduleId={p.module_id} name={p.name} /></div>

                          {/* Proxy info */}
                          <div className="flex items-center gap-2 text-xs text-slate-400 mt-1">
                            <Network size={12} className={p.proxy ? "text-indigo-400" : "text-slate-600"} />
                            {p.module_id === "lingling" ? (
                              <span className="font-mono text-[11px] text-slate-300">
                                {p.fields.transport_mode === "proxy" ? tr("Proxy pool") : p.fields.transport_mode === "mixed" ? tr("Tor + proxies") : "Tor"}
                                {p.fields.transport_mode !== "tor" && p.fields.transport_mode && Array.isArray(p.fields.proxy_ids) && p.fields.proxy_ids.length > 0 && ` · ${p.fields.proxy_ids.map((id: number) => proxies.find(px => px.id === id)?.name || tr("Proxy #{id} (unavailable)", { id })).join(" → ")}`}
                                {p.proxy && ` · ${p.proxy.name}`}
                                {p.fields.transport_mode !== "tor" && p.fields.transport_mode && ` · ${p.fields.proxy_policy === "priority" ? tr("By priority") : tr("Load balancing")}`}
                              </span>
                            ) : p.proxy ? (
                              <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-300">
                                <span>{getCountryFlag(p.proxy.country_code || "")}</span>
                                <span className="uppercase text-indigo-300 font-bold">{p.proxy.scheme}</span>
                                <span>{p.proxy.host}:{p.proxy.port}</span>
                                {p.proxy.country && (
                                  <span className="text-slate-500 font-sans">({p.proxy.country})</span>
                                )}
                              </span>
                            ) : (
                              <span className="text-slate-500 font-sans text-[11px]">{tr("Direct (no proxy)")}</span>
                            )}
                          </div>

                          {/* Priority and Failures */}
                          <div className="flex items-center gap-3 text-[11px] text-slate-500 pt-1">
                            <span>{tr("Priority")}: <strong className="text-slate-300">{p.priority}</strong></span>
                            <span>{tr("Weight")}: <strong className="text-slate-300">{p.weight}</strong></span>
                            {p.consecutive_failures > 0 && (
                              <span className="text-rose-400">{tr("Consecutive failures: {count}", { count: p.consecutive_failures })}</span>
                            )}
                            {p.last_checked_at && (
                              <span>{tr("Last checked")}: <span className="text-slate-400">{new Date(p.last_checked_at).toLocaleString(language)}</span></span>
                            )}
                          </div>

                          {p.notes && (
                            <button
                              type="button"
                              onClick={() => openProfileNotesModal(p)}
                              className="mt-2 flex items-center gap-1.5 text-xs text-amber-300/90 hover:text-amber-200 cursor-pointer max-w-md text-left group/note p-1.5 rounded-lg bg-amber-500/10 border border-amber-500/20"
                              title={p.notes}
                            >
                              <StickyNote size={12} className="shrink-0 text-amber-400 group-hover/note:scale-110 transition-transform" />
                              <span className="truncate">{p.notes}</span>
                            </button>
                          )}
                        </div>

                        {/* Actions */}
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0 pt-0.5">
                          {selectedModule.manifest.id === "freebuff" && (
                            <button type="button" onClick={() => setFreebuffProfile(p)} disabled={selectedModule.status !== "ready"}
                              className="btn-press px-2.5 py-1.5 bg-indigo-600/20 text-indigo-300 rounded-lg text-xs border border-indigo-500/30 disabled:opacity-50">
                              {tr("Log in to Freebuff")}
                            </button>
                          )}
                          <button
                            onClick={() => handleTestProfile(p.id)}
                            disabled={isTesting}
                            className="btn-press flex items-center gap-1 px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-medium border border-white/[0.06] transition-all disabled:opacity-50"
                            title={tr("Test connection through assigned proxy")}
                          >
                            <Play size={11} className={isTesting ? "animate-spin text-indigo-400" : "text-emerald-400"} />
                            <span>{isTesting ? tr("Testing...") : tr("Test")}</span>
                          </button>
                          <button
                            onClick={() => handleExportProfile(p.id)}
                            className="btn-press w-8 h-8 inline-flex items-center justify-center bg-slate-800 hover:bg-slate-700 text-sky-400 rounded-lg text-xs border border-white/[0.06] transition-all"
                            title={tr("Create profile JSON on server (plaintext secrets, not a backup)")}
                          >
                            <FolderCode size={13} />
                          </button>
                          <button
                            onClick={() => handleSyncModels(p.id)}
                            className="btn-press w-8 h-8 inline-flex items-center justify-center bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs border border-white/[0.06] transition-all"
                            title={tr("Sync models from profile")}
                          >
                            <RotateCcw size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => openProfileNotesModal(p)}
                            className={`btn-press p-1.5 rounded-lg text-xs border transition-all cursor-pointer ${
                              p.notes
                                ? "bg-amber-500/15 text-amber-300 border-amber-500/30 hover:bg-amber-500/25"
                                : "bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-200 border-white/[0.06]"
                            }`}
                            title={p.notes ? tr("Note") : tr("Add note")}
                          >
                            <StickyNote size={13} className={p.notes ? "text-amber-400" : "text-slate-400"} />
                          </button>
                          <button
                            onClick={() => openEditModal(p)}
                            className="btn-press w-8 h-8 inline-flex items-center justify-center bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs border border-white/[0.06] transition-all"
                            title={tr("Edit profile")}
                          >
                            <Edit2 size={13} />
                          </button>
                          <button
                            onClick={() => handleDeleteProfile(p.id)}
                            className="btn-press w-8 h-8 inline-flex items-center justify-center bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 rounded-lg text-xs border border-rose-500/20 transition-all"
                            title={tr("Delete profile")}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>

                      {/* Test feedback banner */}
                      {res && (
                        <div
                          className={`mt-3 p-2.5 rounded-lg text-xs flex items-center justify-between border ${
                            res.ok
                              ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-300"
                              : "bg-rose-500/10 border-rose-500/20 text-rose-300"
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            {res.ok ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
                            <span>{res.message}</span>
                          </div>
                          {res.latency !== undefined && (
                            <span className="font-mono text-[11px] font-semibold">{tr("{duration} ms", { duration: res.latency })}</span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </Modal>
      )}

      <Modal isOpen={!!freebuffProfile && selectedModule?.manifest.id === "freebuff" && !isProfileModalOpen}
        onClose={() => setFreebuffProfile(null)} title={tr("Freebuff login: {name}", { name: freebuffProfile?.name || "" })} maxWidth="sm">
        <div className="space-y-3 text-xs">
          <p className="text-slate-400">{tr("The link does not open automatically. Copy it into your chosen browser or click “Open link”. Login is saved on the configured Freebuff server; profile and browser proxy settings are not changed.")}</p>
          <p role="status" aria-live="polite" className="text-indigo-300">{freebuffMessage}</p>
          {freebuffError && <p role="alert" className="text-rose-300">{freebuffError}</p>}
          {freebuffFlow?.status === "pending" && !freebuffError && (
            <>
              <label htmlFor="freebuff-login-url" className="block text-slate-300">{tr("HTTPS login link")}</label>
              <input id="freebuff-login-url" readOnly value={freebuffFlow.loginUrl} onFocus={e => e.currentTarget.select()}
                autoComplete="off" spellCheck={false} className="w-full px-3 py-2 bg-slate-950 border border-white/10 rounded-xl text-slate-200" />
              <div className="flex flex-wrap gap-3">
                <button type="button" className="text-indigo-300 underline" onClick={async () => {
                  try { await navigator.clipboard.writeText(freebuffFlow.loginUrl); setFreebuffMessage(tr("Link copied. Waiting for login...")); }
                  catch { setFreebuffMessage(tr("Select the link and copy it manually.")); }
                }}>{tr("Copy link")}</button>
                <a href={freebuffFlow.loginUrl} target="_blank" rel="noopener noreferrer" className="text-indigo-300 underline">{tr("Open link")}</a>
              </div>
            </>
          )}
          <button type="button" onClick={() => setFreebuffProfile(null)} className="px-3 py-2 bg-slate-800 text-slate-300 rounded-xl">
            {freebuffFlow?.status === "done" ? tr("Close") : tr("Cancel login")}
          </button>
        </div>
      </Modal>

      {/* Create / Edit Profile Modal */}
      {selectedModule && (
        <Modal
          isOpen={isProfileModalOpen}
          onClose={closeProfileModal}
          title={editingProfile ? tr("Edit profile: {name}", { name: editingProfile.name }) : tr("New profile for {name}", { name: selectedModule.manifest.name })}
          maxWidth="lg"
        >
          <form onSubmit={handleSaveProfile} className="space-y-4">
            {formError && (
              <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl text-xs text-rose-300 flex items-center gap-2">
                <AlertCircle size={14} className="shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <QuotaEditor q={q} formQuotas={formQuotas} setFormQuotas={setFormQuotas} quotaUsage={quotaUsage} usageError={usageError} quotaCatalog={quotaCatalog} catalogError={catalogError} allowProfiles={false} onRefresh={editingProfile ? () => loadQuotaUsage(editingProfile.id) : undefined} />

            <div>
              <label htmlFor="module-profile-group" className="block text-xs font-semibold text-slate-300 mb-1">{tr("Group")}</label>
              <input id="module-profile-group" value={formGroupName} onChange={e => setFormGroupName(e.target.value)} className="w-full px-3 py-2 bg-slate-950 border border-white/[0.08] rounded-xl text-xs text-slate-200" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {([["RPM", formRpm, setFormRpm], ["TPM", formTpm, setFormTpm], ["Concurrent requests", formMaxConcurrency, setFormMaxConcurrency]] as const).map(([label, value, setValue]) => (
                <label key={label} className="block text-xs text-slate-300">{tr(label)}
                  <input type="number" min="1" step="1" value={value} onChange={e => setValue(e.target.value)} placeholder={tr("Unlimited")} className="w-full mt-1 px-3 py-2 bg-slate-950 border border-white/[0.08] rounded-xl text-xs text-slate-200" />
                </label>
              ))}
            </div>

            {/* Profile Name */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                {tr("Profile name")} <span className="text-rose-400">*</span>
              </label>
              <input
                type="text"
                required
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder={tr("E.g. Codex Work Account or DeepSeek US Session")}
                className="w-full px-3 py-2 bg-slate-950 border border-white/[0.08] focus:border-indigo-500 rounded-xl text-xs text-slate-200 placeholder-slate-600 focus:outline-hidden"
              />
            </div>

            {/* Proxy Selector */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Network size={13} className="text-indigo-400" />
                  <span>{selectedModule.manifest.id === "lingling" ? tr("Additional single proxy") : tr("Assigned proxy")}</span>
                </span>
                <span className="text-[11px] text-slate-500 font-normal">
                  {selectedModule.manifest.id === "lingling" ? tr("Added after the selected pool") : tr("All module calls use this proxy")}
                </span>
              </label>
              <select
                value={formProxyId || ""}
                disabled={oauthStarting || !!oauthSession || savingProfile || (selectedModule.manifest.id === "lingling" && (formFields.transport_mode || "tor") === "tor")}
                onChange={(e) => setFormProxyId(e.target.value ? Number(e.target.value) : undefined)}
                className="w-full px-3 py-2 bg-slate-950 border border-white/[0.08] focus:border-indigo-500 rounded-xl text-xs text-slate-200 focus:outline-hidden"
              >
                <option value="">{selectedModule.manifest.id === "lingling" ? tr("Do not add (no direct egress)") : tr("Direct / No proxy (direct connection from server)")}</option>
                {proxies.map((px) => (
                  <option key={px.id} value={px.id} disabled={selectedModule.manifest.id === "lingling" && !px.enabled}>
                    {getCountryFlag(px.country_code || "")} [{px.scheme.toUpperCase()}] {px.name} — {px.host}:{px.port} {px.country ? `(${px.country})` : ""}
                  </option>
                ))}
              </select>
            </div>

            {supportsBrowserOAuth && (
              <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/20 space-y-3 text-xs">
                {selectedModule.manifest.id === "qoder" && (
                  <p className="text-slate-300">{tr("Qoder CLI: use the login link below, or cancel login and add a Personal Access Token from Qoder → Settings → Integrations. These are separate account setup methods; a DashScope key is not a Qoder account.")}</p>
                )}
                <p className="text-slate-400 leading-relaxed">
                  {tr("The link does not open automatically: copy it into your chosen browser. For the same IP, configure the browser and profile proxy to use the same static egress IP. The selected proxy is used on the server for token exchange and model calls, but does not control the browser network. The proxy cannot be changed during OAuth.")}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleStartOAuth}
                    disabled={oauthStarting || savingProfile || (!!oauthSession && oauthSession.status !== "error")}
                    className="btn-press px-3 py-2 bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 rounded-xl font-medium disabled:opacity-50"
                  >
                    {oauthStarting ? tr("Getting login link...") : oauthSession?.status === "error" ? tr("Get a new login link") : tr("Get login link")}
                  </button>
                  {(oauthSession || oauthStarting) && (
                    <button type="button" onClick={() => cancelOAuth(true)} disabled={savingProfile} className="btn-press px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl disabled:opacity-50">
                      {tr("Cancel OAuth")}
                    </button>
                  )}
                </div>
                {oauthSession && (
                  <>
                    <div role="status" aria-live="polite" className={oauthSession.status === "authorized" ? "text-emerald-300" : oauthSession.status === "error" ? "text-rose-300" : "text-indigo-300"}>
                      {oauthSession.status === "authorized" ? tr("Authorization complete. Click “Create profile” or “Update profile” to save.") : oauthSession.status === "error" ? (oauthSession.message || tr("Authorization failed. Try again.")) : tr("Waiting for browser login… Session valid for {minutes} minutes.", { minutes: oauthSession.moduleId === "qoder" ? 5 : 10 })}
                    </div>
                    {oauthSession.status === "pending" && (
                      <>
                        <label htmlFor="module-oauth-url" className="block text-slate-300">{tr("Login link — copy into your chosen browser")}</label>
                        <input
                          id="module-oauth-url"
                          type="text"
                          readOnly
                          value={oauthSession.auth_url}
                          onFocus={(e) => e.currentTarget.select()}
                          autoComplete="off"
                          spellCheck={false}
                          className="w-full px-3 py-2 bg-slate-950 border border-white/[0.08] focus:border-indigo-500 rounded-xl text-slate-200 focus:outline-hidden"
                        />
                        {oauthSession.moduleId === "qoder" ? <p className="text-slate-400 leading-relaxed">{tr("Qoder CLI automatically checks for login completion. You do not need to paste callback URLs or tokens.")}</p> : <>
                        <p className="text-slate-400 leading-relaxed">
                          {oauthSession.loopback ? tr("Callback may be automatic when browser and server share a computer.") : tr("Automatic callback unavailable.")}
                          {tr("If login did not complete here, copy the full URL from the address bar after login (even if localhost did not open) and paste it below. Do not paste tokens.")}
                        </p>
                        <label htmlFor="module-oauth-callback" className="block text-slate-300">{tr("Callback URL after login")}</label>
                        <input
                          id="module-oauth-callback"
                          type="text"
                          value={callbackUrl}
                          onChange={(e) => setCallbackUrl(e.target.value)}
                          autoComplete="off"
                          spellCheck={false}
                          placeholder="http://localhost:…/callback?code=…&state=…"
                          disabled={oauthCallbackBusy}
                          className="w-full px-3 py-2 bg-slate-950 border border-white/[0.08] focus:border-indigo-500 rounded-xl text-slate-200 placeholder-slate-600 focus:outline-hidden"
                        />
                        <button type="button" onClick={handleOAuthCallback} disabled={oauthCallbackBusy || !callbackUrl.trim()} className="btn-press px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl disabled:opacity-50">
                          {oauthCallbackBusy ? tr("Processing...") : tr("Submit callback URL")}
                        </button>
                        </>}
                      </>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Priority & Weight */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">{tr("Priority (1 = highest)")}</label>
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={formPriority}
                  onChange={(e) => setFormPriority(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-slate-950 border border-white/[0.08] focus:border-indigo-500 rounded-xl text-xs text-slate-200 focus:outline-hidden"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">{tr("Weight (Round-Robin)")}</label>
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={formWeight}
                  onChange={(e) => setFormWeight(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-slate-950 border border-white/[0.08] focus:border-indigo-500 rounded-xl text-xs text-slate-200 focus:outline-hidden"
                />
              </div>
            </div>

            {/* Dynamic Module Fields defined in manifest.json */}
            {selectedModule.manifest.fields && selectedModule.manifest.fields.length > 0 && (
              <div className="pt-2 border-t border-white/[0.06] space-y-3">
                <div className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <Shield size={13} className="text-indigo-400" />
                  <span>{tr("Module authorization parameters")}</span>
                </div>

                {selectedModule.manifest.fields.filter((field) => (!oauthSession || (field.type !== "password" && !["auth_json", "access_token", "refresh_token", "id_token"].includes(field.key))) &&
                  (selectedModule.manifest.id !== "lingling" || !((formFields.transport_mode || "tor") === "proxy" && ["lanes", "countries", "fallback_countries", "preferred_countries", "tor_path"].includes(field.key))) &&
                  (selectedModule.manifest.id !== "lingling" || !((formFields.transport_mode || "tor") === "tor" && ["proxy_ids", "proxy_policy"].includes(field.key)))).map((field) => {
                  const isPassword = field.type === "password";
                  const showPass = !!showPasswordFields[field.key];
                  const rawValue = formFields[field.key] ?? field.default;
                  const pool = Array.isArray(rawValue) ? rawValue as number[] : [];
                  const value = rawValue === undefined ? "" : typeof rawValue === "string" ? rawValue : JSON.stringify(rawValue);

                  return (
                    <div key={field.key} className="space-y-1">
                      <label className="block text-xs text-slate-300 flex items-center justify-between">
                        <span>
                          {field.label} {field.required && <span className="text-rose-400">*</span>}
                        </span>
                        {field.description && (
                          <span className="text-[11px] text-slate-500">{field.description}</span>
                        )}
                      </label>

                      {selectedModule.manifest.id === "lingling" && field.key === "proxy_ids" ? (
                        <fieldset className="space-y-2" aria-label={tr("Lingling proxy pool")}>
                          <legend className="sr-only">{tr("Lingling proxy pool")}</legend>
                          <p className="text-xs text-slate-400">{tr("Add your own HTTP / HTTPS / SOCKS5 gateway under “Proxies”, then select it here. There is no direct connection.")}</p>
                          {proxies.length === 0 && <p role="status" className="text-xs text-amber-300">{tr("First add a proxy under “Proxies”.")}</p>}
                          <div className="space-y-1">
                            {proxies.map(px => (
                              <label key={px.id} className="flex items-center gap-2 text-xs text-slate-300">
                                <input type="checkbox" checked={pool.includes(px.id)} disabled={!px.enabled && !pool.includes(px.id)}
                                  onChange={e => setFormFields({ ...formFields, proxy_ids: e.target.checked ? [...pool, px.id] : pool.filter(id => id !== px.id) })} />
                                {px.name} [{px.scheme.toUpperCase()}]{!px.enabled && ` (${tr("Disabled")})`}
                              </label>
                            ))}
                          </div>
                          {pool.map((id, index) => (
                            <div key={id} className="flex items-center gap-2 text-xs text-slate-300">
                              <span className="flex-1">{index + 1}. {proxies.find(px => px.id === id)?.name || tr("Proxy #{id} (unavailable)", { id })}</span>
                              <button type="button" disabled={index === 0} aria-label={tr("Move proxy {id} up", { id })}
                                onClick={() => { const next = [...pool]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; setFormFields({ ...formFields, proxy_ids: next }); }}
                                className="px-2 py-1 rounded bg-slate-800 disabled:opacity-30">↑</button>
                              <button type="button" disabled={index === pool.length - 1} aria-label={tr("Move proxy {id} down", { id })}
                                onClick={() => { const next = [...pool]; [next[index], next[index + 1]] = [next[index + 1], next[index]]; setFormFields({ ...formFields, proxy_ids: next }); }}
                                className="px-2 py-1 rounded bg-slate-800 disabled:opacity-30">↓</button>
                              <button type="button" aria-label={tr("Remove proxy {id}", { id })} onClick={() => setFormFields({ ...formFields, proxy_ids: pool.filter(value => value !== id) })}
                                className="px-2 py-1 rounded bg-slate-800">×</button>
                            </div>
                          ))}
                        </fieldset>
                      ) : field.type === "textarea" ? (
                        <textarea
                          rows={3}
                          required={field.required}
                          value={value}
                          onChange={(e) => setFormFields({ ...formFields, [field.key]: e.target.value })}
                          placeholder={field.placeholder || ""}
                          className="w-full px-3 py-2 bg-slate-950 border border-white/[0.08] focus:border-indigo-500 rounded-xl text-xs text-slate-200 font-mono placeholder-slate-600 focus:outline-hidden"
                        />
                      ) : field.type === "select" && field.options ? (
                        <select
                          aria-label={field.label}
                          required={field.required}
                          value={value}
                          onChange={(e) => {
                            setFormFields({ ...formFields, [field.key]: e.target.value });
                            if (selectedModule.manifest.id === "lingling" && field.key === "transport_mode" && e.target.value === "tor") setFormProxyId(undefined);
                          }}
                          className="w-full px-3 py-2 bg-slate-950 border border-white/[0.08] focus:border-indigo-500 rounded-xl text-xs text-slate-200 focus:outline-hidden"
                        >
                          <option value="">{tr("Select a value...")}</option>
                          {field.options.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <div className="relative">
                          <input
                            type={isPassword ? (showPass ? "text" : "password") : field.type === "number" ? "number" : "text"}
                            required={field.required}
                            disabled={selectedModule.manifest.id === "qoder" && field.key === "cli_path" && (oauthStarting || !!oauthSession || savingProfile)}
                            value={value}
                            onChange={(e) => setFormFields({ ...formFields, [field.key]: e.target.value })}
                            placeholder={field.placeholder || ""}
                            className="w-full px-3 py-2 bg-slate-950 border border-white/[0.08] focus:border-indigo-500 rounded-xl text-xs text-slate-200 font-mono placeholder-slate-600 focus:outline-hidden pr-8"
                          />
                          {isPassword && (
                            <button
                              type="button"
                              onClick={() =>
                                setShowPasswordFields({
                                  ...showPasswordFields,
                                  [field.key]: !showPass,
                                })
                              }
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
                            >
                              {showPass ? <EyeOff size={14} /> : <Eye size={14} />}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Profile Notes */}
            <div className="pt-2 border-t border-white/[0.06] space-y-1">
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                {tr("Notes")}
              </label>
              <textarea
                value={formProfileNotes}
                onChange={(e) => setFormProfileNotes(e.target.value)}
                placeholder={tr("Personal notes for this module profile / key...")}
                rows={3}
                className="w-full px-3 py-2 bg-slate-950 border border-white/[0.08] focus:border-indigo-500 rounded-xl text-xs text-slate-200 placeholder-slate-600 focus:outline-hidden resize-y"
              />
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-2 pt-4 border-t border-white/[0.06]">
              <button
                type="button"
                onClick={closeProfileModal}
                disabled={savingProfile}
                className="btn-press px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-medium border border-white/[0.06]"
              >
                {tr("Cancel")}
              </button>
              <button
                type="submit"
                disabled={savingProfile || oauthStarting || (!!oauthSession && oauthSession.status !== "authorized")}
                className="btn-press px-4 py-2 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white rounded-xl text-xs font-semibold shadow-md shadow-indigo-600/20 disabled:opacity-50"
              >
                {savingProfile ? tr("Saving...") : editingProfile ? tr("Update profile") : tr("Create profile")}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Quick Notes Modal for Module */}
      <NotesModal
        isOpen={notesModalOpen}
        onClose={() => {
          setNotesModalOpen(false);
          setNotesModule(null);
        }}
        title={tr("Note: {name}", { name: notesModule?.manifest.name || tr("Module") })}
        subtitle={tr("Module ID: {id}", { id: notesModule?.manifest.id || "" })}
        entityType="module"
        initialNotes={notesModule?.notes || ""}
        onSave={handleSaveNotes}
        onClear={handleClearNotes}
      />

      {/* Quick Notes Modal for Module Profile */}
      <NotesModal
        isOpen={profileNotesModalOpen}
        onClose={() => {
          setProfileNotesModalOpen(false);
          setSelectedProfileForNotes(null);
        }}
        title={tr("Note: {name}", { name: selectedProfileForNotes?.name || tr("Profile") })}
        subtitle={tr("Profile ID: {id} • Module: {module}", { id: selectedProfileForNotes?.id || "", module: selectedModule?.manifest.name || "" })}
        entityType="module"
        initialNotes={selectedProfileForNotes?.notes || ""}
        onSave={handleSaveProfileNotes}
        onClear={handleClearProfileNotes}
      />
    </div>
  );
};
