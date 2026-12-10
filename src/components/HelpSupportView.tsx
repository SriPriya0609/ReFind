import { ShieldCheck, Sparkles, HelpCircle } from 'lucide-react';

export function HelpSupportView() {
  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-slate-900">
          Help &amp; Recovery Guide
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Understand how TracePoint matches items, protects ownership claims, and facilitates safe handoffs.
        </p>
      </div>

      <div className="grid md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
          <Sparkles className="w-5 h-5 text-blue-700" />
          <h2 className="font-display text-base font-semibold text-slate-900">
            1. Weighted AI Matching
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Reports are scored across visual attributes (35%), semantic description &amp; brand (35%), location proximity (15%), and timeline plausibility (15%).
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
          <ShieldCheck className="w-5 h-5 text-emerald-700" />
          <h2 className="font-display text-base font-semibold text-slate-900">
            2. Blind Verification
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Found-item photos stay shielded from claimants until they pass AI-generated ownership questions derived from hidden features and contents.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
          <HelpCircle className="w-5 h-5 text-slate-700" />
          <h2 className="font-display text-base font-semibold text-slate-900">
            3. Safe Custody Handoff
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Once verified, a unique handoff code is issued. Always meet at staffed security desks or well-lit public reception points.
          </p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h2 className="font-display text-lg font-semibold text-slate-900">
          Frequently Asked Questions
        </h2>
        <div className="divide-y divide-slate-100 text-sm">
          <div className="py-3">
            <div className="font-semibold text-slate-900">
              What should I avoid putting in public descriptions?
            </div>
            <p className="text-slate-600 text-xs mt-1 leading-relaxed">
              Do not paste full government ID numbers, credit card numbers, or passwords. Use the &ldquo;Hidden / Additional Identifying Details&rdquo; field for clues that only you or the true owner would recognize.
            </p>
          </div>
          <div className="py-3">
            <div className="font-semibold text-slate-900">
              What happens if ownership verification fails or two people claim the same item?
            </div>
            <p className="text-slate-600 text-xs mt-1 leading-relaxed">
              Click &ldquo;Flag a dispute for admin review&rdquo; inside the AI Match Center. Platform administrators review the evidence and resolve disputes safely.
            </p>
          </div>
          <div className="py-3">
            <div className="font-semibold text-slate-900">
              How is my contact information protected?
            </div>
            <p className="text-slate-600 text-xs mt-1 leading-relaxed">
              Your email and phone number are stored in an isolated private record accessible only to you and verified administrators.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
