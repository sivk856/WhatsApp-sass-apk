import React, { useState } from 'react';
import { Cloud, CloudUpload, CloudDownload, LogOut, Loader2, CheckCircle2 } from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import { useToast } from '../context/ToastContext';
import { api, getErrorMessage } from '../lib/api';
import { backupWorkspaceToFirestore, fetchCloudBackupCounts } from '../lib/firestoreSync';
import { FIREBASE_PROJECT_ID } from '../lib/firebase';
import type { AIAgentConfig, Contact, WhatsAppTemplate } from '../types';

interface CloudSyncCardProps {
  workspaceName: string;
  canSync: boolean;
}

export function CloudSyncCard({ workspaceName, canSync }: CloudSyncCardProps) {
  const { firebaseUser, authReady, signingIn, signInWithGoogle, signOutFirebase } = useFirebase();
  const { showToast } = useToast();
  const [backingUp, setBackingUp] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [lastSummary, setLastSummary] = useState<string | null>(null);

  const handleConnect = async () => {
    try {
      const user = await signInWithGoogle(workspaceName);
      showToast(`Connected as ${user.email || user.displayName || 'Google user'}`, 'success');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const handleDisconnect = async () => {
    try {
      await signOutFirebase();
      setLastSummary(null);
      showToast('Google Cloud account disconnected', 'info');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const handleBackup = async () => {
    if (!firebaseUser) return;
    setBackingUp(true);
    try {
      const [contactsRes, templatesRes, aiRes] = await Promise.all([
        api.get<Contact[]>('/whatsapp/contacts'),
        api.get<WhatsAppTemplate[]>('/whatsapp/templates'),
        api.get<AIAgentConfig>('/whatsapp/ai-agent'),
      ]);
      const summary = await backupWorkspaceToFirestore({
        user: firebaseUser,
        workspaceName,
        contacts: contactsRes.data || [],
        templates: templatesRes.data || [],
        aiConfig: aiRes.data || null,
      });
      const text = `Backed up ${summary.contactsCount} contacts, ${summary.templatesCount} templates${summary.aiConfigSynced ? ', and AI settings' : ''}.`;
      setLastSummary(text);
      showToast('Cloud backup complete', 'success');
    } catch (err) {
      let msg = getErrorMessage(err);
      try {
        const parsed = JSON.parse(msg);
        if (parsed?.error) msg = parsed.error;
      } catch {
        // Use plain message
      }
      showToast(msg, 'error');
    } finally {
      setBackingUp(false);
    }
  };

  const handleRestore = async () => {
    if (!firebaseUser) return;
    setRestoring(true);
    try {
      const cloudData = await fetchCloudBackupCounts(firebaseUser);
      let restoredContacts = 0;
      let restoredTemplates = 0;

      if (cloudData.contacts.length > 0) {
        const imp = await api.post<{ imported: number; skipped: number }>('/whatsapp/contacts/import', {
          contacts: cloudData.contacts,
        });
        restoredContacts = imp.data?.imported ?? 0;
      }

      if (cloudData.templates.length > 0) {
        const existingRes = await api.get<WhatsAppTemplate[]>('/whatsapp/templates');
        const existingKeys = new Set(
          (existingRes.data || []).map((t) => `${t.name}__${t.language}`)
        );
        for (const tpl of cloudData.templates) {
          const key = `${tpl.name}__${tpl.language}`;
          if (!existingKeys.has(key)) {
            await api.post('/whatsapp/templates', tpl);
            restoredTemplates += 1;
          }
        }
      }

      if (cloudData.aiConfig) {
        await api.put('/whatsapp/ai-agent', cloudData.aiConfig);
      }

      const text = `Restored ${restoredContacts} new contacts, ${restoredTemplates} new templates${cloudData.aiConfig ? ', and AI settings' : ''}.`;
      setLastSummary(text);
      showToast('Cloud restore complete', 'success');
    } catch (err) {
      let msg = getErrorMessage(err);
      try {
        const parsed = JSON.parse(msg);
        if (parsed?.error) msg = parsed.error;
      } catch {
        // Use plain message
      }
      showToast(msg, 'error');
    } finally {
      setRestoring(false);
    }
  };

  return (
    <section className="bg-[#141414] border border-[#242424] rounded-2xl overflow-hidden">
      <div className="p-5 border-b border-[#242424] flex items-center justify-between gap-2.5 bg-white/[0.02]">
        <div className="flex items-center gap-2.5">
          <Cloud className="w-5 h-5 text-[#25D366]" />
          <h3 className="font-bold text-sm text-white">Firebase Cloud Sync</h3>
        </div>
        <span className="text-[10px] font-mono text-gray-500">{FIREBASE_PROJECT_ID}</span>
      </div>

      <div className="p-5 space-y-4">
        {!authReady ? (
          <div className="flex items-center gap-2 text-xs text-gray-400">
            <Loader2 className="w-4 h-4 animate-spin text-[#25D366]" /> Checking Firebase session...
          </div>
        ) : !firebaseUser ? (
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <p className="text-xs text-gray-400 leading-relaxed max-w-lg">
              Sign in with Google to back up and restore your CRM contacts, WhatsApp templates, and AI agent settings in Firestore across devices and server restarts.
            </p>
            <button
              type="button"
              onClick={handleConnect}
              disabled={signingIn}
              className="shrink-0 bg-white hover:bg-gray-100 disabled:opacity-60 text-black font-bold text-xs py-2.5 px-4 rounded-xl flex items-center justify-center gap-2 cursor-pointer"
            >
              {signingIn ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Cloud className="w-4 h-4" />
              )}
              Continue with Google
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-[#0d0d0d] border border-[#222222] rounded-xl p-3.5">
              <div className="flex items-center gap-3 min-w-0">
                {firebaseUser.photoURL ? (
                  <img
                    src={firebaseUser.photoURL}
                    alt={firebaseUser.displayName || 'Google user'}
                    className="w-9 h-9 rounded-full object-cover border border-[#2a2a2a] shrink-0"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-[#25D366]/15 text-[#25D366] flex items-center justify-center font-bold text-xs shrink-0">
                    {(firebaseUser.displayName || firebaseUser.email || 'U')[0].toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white truncate">
                    {firebaseUser.displayName || 'Connected Account'}
                  </p>
                  <p className="text-xs text-gray-400 truncate flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#25D366] shrink-0" />
                    {firebaseUser.email}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleDisconnect}
                className="self-start sm:self-auto text-xs font-semibold text-gray-400 hover:text-red-400 flex items-center gap-1.5 px-3 py-1.5 rounded-lg hover:bg-red-500/10 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Disconnect
              </button>
            </div>

            {canSync ? (
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={handleBackup}
                  disabled={backingUp || restoring}
                  className="bg-[#25D366] hover:bg-[#25D366]/90 disabled:opacity-50 text-black font-bold text-xs py-2.5 px-4 rounded-xl flex items-center gap-2 cursor-pointer"
                >
                  {backingUp ? <Loader2 className="w-4 h-4 animate-spin" /> : <CloudUpload className="w-4 h-4" />}
                  Backup to Cloud
                </button>
                <button
                  type="button"
                  onClick={handleRestore}
                  disabled={backingUp || restoring}
                  className="bg-[#222222] hover:bg-[#2c2c2c] disabled:opacity-50 text-white font-bold text-xs py-2.5 px-4 rounded-xl flex items-center gap-2 cursor-pointer border border-[#2f2f2f]"
                >
                  {restoring ? <Loader2 className="w-4 h-4 animate-spin" /> : <CloudDownload className="w-4 h-4" />}
                  Restore from Cloud
                </button>
              </div>
            ) : (
              <p className="text-xs text-amber-300">
                Only workspace Admins and Managers can run full cloud backup or restore.
              </p>
            )}

            {lastSummary && (
              <p className="text-xs text-[#a3f5c2] bg-[#25D366]/10 border border-[#25D366]/20 rounded-xl px-3.5 py-2.5">
                {lastSummary}
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
