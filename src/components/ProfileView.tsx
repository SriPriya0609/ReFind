import { useState } from 'react';
import { sendEmailVerification, sendPasswordResetEmail, type User } from 'firebase/auth';
import { CheckCircle2, Mail, ShieldCheck } from 'lucide-react';
import type { UserPrivateInfo, UserProfile } from '../types';
import { auth } from '../lib/firebase';
import { updateUserProfileSettings } from '../lib/firestoreService';

interface ProfileViewProps {
  user: User;
  profile: UserProfile;
  privateInfo: UserPrivateInfo;
  isServerAdmin: boolean;
}

export function ProfileView({ user, profile, privateInfo, isServerAdmin }: ProfileViewProps) {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [phone, setPhone] = useState(privateInfo.phone || '');
  const [preferredContact, setPreferredContact] = useState(privateInfo.preferredContact);
  const [campusOrCity, setCampusOrCity] = useState(privateInfo.campusOrCity || '');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback('');
    try {
      await updateUserProfileSettings(user.uid, {
        displayName,
        phone,
        preferredContact,
        campusOrCity,
      });
      setFeedback('Profile preferences saved.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to save changes.');
    } finally {
      setSaving(false);
    }
  }

  async function handleResendVerification() {
    try {
      await sendEmailVerification(user);
      setFeedback('Verification email dispatched. Check your inbox.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to send verification email.');
    }
  }

  async function handleSendPasswordReset() {
    if (!user.email) return;
    try {
      await sendPasswordResetEmail(auth, user.email);
      setFeedback(`Password reset email sent to ${user.email}.`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to send reset email.');
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-slate-900">
          Profile &amp; Security
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Manage your investigator profile, isolated contact preferences, and account security.
        </p>
      </div>

      {feedback && (
        <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-sm text-blue-900">
          {feedback}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <div className="text-base font-semibold text-slate-900">{profile.displayName}</div>
            <div className="text-xs text-slate-500 mt-0.5">{privateInfo.email}</div>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
              <ShieldCheck className="w-4 h-4 text-blue-700" />
              Role: {isServerAdmin || profile.role === 'admin' ? 'Administrator' : 'Standard User'}
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
              <CheckCircle2 className="w-4 h-4" />
              {user.emailVerified ? 'Email Verified' : 'Verification Pending'}
            </span>
          </div>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Display Name
              </label>
              <input
                type="text"
                required
                maxLength={100}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Campus / City Region
              </label>
              <input
                type="text"
                maxLength={120}
                value={campusOrCity}
                onChange={(e) => setCampusOrCity(e.target.value)}
                placeholder="e.g., North Campus / Downtown"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Private Phone (Isolated PII)
              </label>
              <input
                type="tel"
                maxLength={40}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+1 (555) 000-0000"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Preferred Handoff Contact
              </label>
              <select
                value={preferredContact}
                onChange={(e) =>
                  setPreferredContact(e.target.value as UserPrivateInfo['preferredContact'])
                }
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="in_app">In-App Notifications</option>
                <option value="email">Verified Email</option>
                <option value="phone">Phone Call / SMS</option>
                <option value="desk">Campus / Venue Desk</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200">
            <div className="flex flex-wrap items-center gap-3">
              {!user.emailVerified && (
                <button
                  type="button"
                  onClick={handleResendVerification}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-amber-300 bg-amber-50 text-amber-900 rounded-lg"
                >
                  <Mail className="w-3.5 h-3.5" />
                  Resend Verification Email
                </button>
              )}
              <button
                type="button"
                onClick={handleSendPasswordReset}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 underline"
              >
                Send password reset link
              </button>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 bg-blue-700 text-white text-sm font-medium rounded-lg hover:bg-blue-800 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
