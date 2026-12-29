import React, { useEffect, useRef, useState } from 'react';
import { extractCompanyDetailsFromDescription } from '../../shared/companyProfile';
import { defaultLocalProfile } from '../../shared/communityStatus';
import type { LanguageCode, UserModelProfile, WorkspaceRecord } from '../../shared/types';
import { WorkspaceIcon } from './WorkspaceIcon';

interface Props {
  workspace: WorkspaceRecord;
  userModels: UserModelProfile[];
  onSaveWorkspace: (patch: Partial<WorkspaceRecord>) => Promise<void>;
  onSaveModel: (input: Pick<UserModelProfile, 'label' | 'connector' | 'modelId' | 'baseUrl' | 'authMode' | 'enabled' | 'isDefault'> & { id?: string }) => Promise<void>;
  onOpenExternal: (url: string) => void;
}

const localAddress = 'http://127.0.0.1:11434';
const splitList = (value: string) => value.split(',').map(item => item.trim()).filter(Boolean);

const QUICK_PRESETS = [
  {
    id: 'studio',
    label: 'Software & AI Studio',
    companyName: 'My Software Studio',
    industry: 'Software Studio & Custom Engineering',
    description:
      'Software studio building websites, SaaS platforms, CRM dashboards, mobile apps, and AI workflow automation.',
    services: 'Website Development, Custom Software Development, SaaS Products, AI-Assisted Business Tools',
    markets: 'International, UAE, UK, USA',
  },
  {
    id: 'agency',
    label: 'Digital Agency',
    companyName: 'My Digital Agency',
    industry: 'Digital Agency & Growth',
    description:
      'Digital agency delivering website redesign, SEO, e-commerce stores, booking systems, and workflow automation.',
    services: 'Website Redesign & UI/UX, SEO & Search Optimization, E-Commerce Platforms, Booking Systems',
    markets: 'UAE, UK, USA, Pakistan',
  },
  {
    id: 'solo',
    label: 'Solo Developer',
    companyName: 'Independent Dev Studio',
    industry: 'Software Engineering',
    description:
      'Independent full-stack developer building web apps, API integrations, and AI tools for startups.',
    services: 'Website Development, Custom Software Development, API Integrations, AI Chatbots',
    markets: 'International, USA, UK, EU',
  },
  {
    id: 'business',
    label: 'Business Ops',
    companyName: 'My Commercial Business',
    industry: 'E-Commerce & Operations',
    description:
      'Business automating inventory tracking, customer bookings, and operations workflows.',
    services: 'E-Commerce Platforms, Inventory Management, Process & Workflow Automation',
    markets: 'Pakistan, UAE, Saudi Arabia, UK',
  },
];

type SetupMode = 'offline' | 'local_ollama';

export const OnboardingWizard: React.FC<Props> = ({ workspace, userModels, onSaveWorkspace, onSaveModel, onOpenExternal }) => {
  const currentModel = defaultLocalProfile(userModels);
  const heading = useRef<HTMLHeadingElement>(null);
  const alert = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState<number>(workspace.onboardingStep > 0 ? 1 : 0);
  const [companyName, setCompanyName] = useState(
    workspace.companyName === 'My Company' ? '' : workspace.companyName,
  );
  const [companyDescription, setCompanyDescription] = useState(workspace.companyDescription || '');
  const [companyIndustry, setCompanyIndustry] = useState(workspace.companyIndustry || '');
  const [companyWebsite, setCompanyWebsite] = useState(workspace.companyWebsite || '');
  const [companyContact, setCompanyContact] = useState(workspace.companyContact || '');
  const [language, setLanguage] = useState<LanguageCode>(workspace.language);
  const [timezone, setTimezone] = useState(workspace.timezone || 'Asia/Karachi');
  const [markets, setMarkets] = useState(workspace.preferredMarkets.join(', '));
  const [services, setServices] = useState(workspace.serviceAreas.join(', '));
  const [projectDir, setProjectDir] = useState(workspace.approvedProjectDir);
  const [showMore, setShowMore] = useState(false);
  const [autoFillNote, setAutoFillNote] = useState('');

  const [setupMode, setSetupMode] = useState<SetupMode>(currentModel ? 'local_ollama' : 'offline');
  const [ollamaModelId, setOllamaModelId] = useState(currentModel?.modelId || '');
  const [ollamaBaseUrl, setOllamaBaseUrl] = useState(currentModel?.baseUrl || localAddress);
  const [colabEmail, setColabEmail] = useState(workspace.colabAccountEmail || '');
  const [colabRuntime, setColabRuntime] = useState<'cpu' | 't4' | 'l4'>(workspace.colabDefaultRuntime || 'cpu');
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState('');

  useEffect(() => { heading.current?.focus(); }, [step]);
  useEffect(() => { if (saveError) alert.current?.focus(); }, [saveError]);

  const applyPreset = (preset: (typeof QUICK_PRESETS)[number]) => {
    if (!companyName.trim()) setCompanyName(preset.companyName);
    if (!companyIndustry.trim()) setCompanyIndustry(preset.industry);
    if (!companyDescription.trim()) setCompanyDescription(preset.description);
    if (!services.trim()) setServices(preset.services);
    if (!markets.trim()) setMarkets(preset.markets);
    setShowMore(true);
    setAutoFillNote('Example added to blank fields. Check the details before continuing.');
  };

  const suggestDetails = () => {
    const result = extractCompanyDetailsFromDescription(companyDescription, companyName || 'My Company');
    if (!companyName.trim() && result.companyName) setCompanyName(result.companyName);
    if (!companyIndustry.trim() && result.companyIndustry) setCompanyIndustry(result.companyIndustry);
    if (!companyWebsite.trim() && result.companyWebsite) setCompanyWebsite(result.companyWebsite);
    if (!companyContact.trim() && result.companyContact) setCompanyContact(result.companyContact);
    if (!services.trim()) setServices(result.serviceAreas.join(', '));
    if (!markets.trim()) setMarkets(result.preferredMarkets.join(', '));
    setShowMore(true);
    setAutoFillNote(result.matchedSignals.length
      ? 'Review the suggestions in the fields below. Only blank fields were filled.'
      : 'No details recognized. You can enter them below.');
  };

  const setModelPreference = async () => {
    if (setupMode === 'offline') {
      if (currentModel) await onSaveModel({ ...currentModel, isDefault: false });
      return;
    }

    const modelId = ollamaModelId.trim();
    const baseUrl = ollamaBaseUrl.trim() || localAddress;
    const existing = userModels.find(profile => profile.connector === 'local_ollama'
      && profile.modelId === modelId && (profile.baseUrl || localAddress) === baseUrl);
    if (existing?.id && existing.id === currentModel?.id) return;
    await onSaveModel({
      id: existing?.id,
      label: existing?.label || 'Local Ollama',
      connector: 'local_ollama', modelId, baseUrl, authMode: 'local', enabled: true, isDefault: true,
    });
  };

  const saveStep = async (finish: boolean) => {
    if (busy) return;
    setBusy(true);
    setSaveError('');
    const company = companyName.trim() || 'My Company';
    try {
      if (finish && step === 1) {
        if (setupMode === 'local_ollama' && !ollamaModelId.trim()) {
          setSaveError('Enter an installed model name or choose offline templates.');
          return;
        }
        try {
          await setModelPreference();
        } catch {
          setSaveError('Could not save the model. Check the model name and local server address, or choose offline templates.');
          return;
        }
      }
      await onSaveWorkspace({
        name: company === workspace.companyName ? workspace.name : `${company} Workspace`,
        companyName: company,
        companyDescription: companyDescription.trim(),
        companyIndustry: companyIndustry.trim(),
        companyWebsite: companyWebsite.trim(),
        companyContact: companyContact.trim(),
        serviceAreas: splitList(services),
        preferredMarkets: splitList(markets),
        language,
        timezone: timezone.trim() || workspace.timezone,
        approvedProjectDir: projectDir.trim(),
        colabAccountEmail: colabEmail.trim(),
        colabDefaultRuntime: colabRuntime,
        onboardingCompleted: finish,
        onboardingStep: finish ? 2 : 1,
      });
      if (!finish) setStep(1);
    } catch (err) {
      if (/time zone/i.test(String(err))) {
        setStep(0);
        setShowMore(true);
        setSaveError('Enter a valid time zone such as Asia/Karachi or UTC.');
      } else {
        setSaveError('Could not save your workspace. Check the data folder and try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  const chooseFolder = async () => {
    try {
      const folder = await window.nexora.workspace.pickDir();
      if (folder) setProjectDir(folder);
    } catch {
      setSaveError('Could not open the folder picker. You can enter a folder path instead.');
    }
  };

  return (
    <main className="wizard-wrap" dir={language === 'ur' ? 'rtl' : 'ltr'}>
      <section className="setup-card" aria-labelledby="setup-heading">
        <header className="setup-top">
          {step === 0 ? (
            <div className="brand-mark"><span className="brand-badge">N</span> Nexora AI</div>
          ) : (
            <button type="button" className="setup-link" disabled={busy} onClick={() => { setSaveError(''); setStep(0); }}>
              <WorkspaceIcon name="back" /> Back
            </button>
          )}
          <div className="setup-progress">
            Step {step + 1} of 2 <i className="filled" /><i className={step ? 'filled' : ''} />
          </div>
        </header>
        <form onSubmit={event => { event.preventDefault(); void saveStep(step === 1); }}>
          <h1 id="setup-heading" ref={heading} tabIndex={-1}>{step ? 'Choose how to work' : 'Set up your workspace'}</h1>
          <p className="setup-subtitle">{step
            ? 'Start offline or choose a model already installed on this computer.'
            : 'Tell Nexora who you work for. You can change these details in Settings.'}</p>
          {step === 0 ? (
            <>
              <div className="setup-field">
                <label htmlFor="setup-name">Your name or business</label>
                <input id="setup-name" className="input" value={companyName} onChange={e => setCompanyName(e.target.value)}
                  placeholder="e.g. Acme Studio" />
              </div>
              <div className="setup-field">
                <label htmlFor="setup-description">What do you do? <span>Optional</span></label>
                <textarea id="setup-description" className="textarea" rows={3} value={companyDescription}
                  onChange={e => setCompanyDescription(e.target.value)} placeholder="We design websites for local businesses." />
              </div>
              <div className="setup-tools">
                <details className="setup-presets">
                  <summary>Use an example</summary>
                  <small>Choose an example to fill empty fields. Edit or remove any detail before saving.</small>
                  <div className="preset-row">
                    {QUICK_PRESETS.map(preset => (
                      <button className="preset-chip" key={preset.id} type="button" onClick={() => applyPreset(preset)}>
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </details>
                {companyDescription.trim() && <button type="button" className="setup-link" onClick={suggestDetails}>
                  Suggest details from description
                </button>}
              </div>
              {autoFillNote && <p role="status" className="setup-note">{autoFillNote}</p>}
              <button type="button" className="setup-more" onClick={() => setShowMore(!showMore)}
                aria-expanded={showMore} aria-controls="setup-more-fields">
                <WorkspaceIcon name="settings" /> Customize industry, language &amp; folders <WorkspaceIcon name="down" />
              </button>
              <div id="setup-more-fields" className="setup-grid" hidden={!showMore}>
                <label>Industry<input className="input" value={companyIndustry} onChange={e => setCompanyIndustry(e.target.value)} /></label>
                <label>Website<input className="input" value={companyWebsite} onChange={e => setCompanyWebsite(e.target.value)} placeholder="https://example.com" /></label>
                <label>Services<input className="input" value={services} onChange={e => setServices(e.target.value)} placeholder="Separate with commas" /></label>
                <label>Markets<input className="input" value={markets} onChange={e => setMarkets(e.target.value)} placeholder="Separate with commas" /></label>
                <label>Language<select className="select" value={language} onChange={e => setLanguage(e.target.value as LanguageCode)}>
                  <option value="en">English</option>
                  <option value="ur">اردو (Urdu)</option>
                  <option value="ur-Latn">Roman Urdu</option>
                </select></label>
                <label>Time zone<input className="input" aria-label="Timezone" value={timezone} onChange={e => setTimezone(e.target.value)} /></label>
                <label className="setup-wide">Business contact<input className="input" value={companyContact} onChange={e => setCompanyContact(e.target.value)} /></label>
                <div className="setup-wide">
                  <label htmlFor="setup-folder">Project folder</label>
                  <div className="setup-folder">
                    <input id="setup-folder" className="input" value={projectDir} onChange={e => setProjectDir(e.target.value)} />
                    <button type="button" className="btn" onClick={() => void chooseFolder()}>Browse</button>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="setup-choices" role="group" aria-label="Default reply mode">
                <button type="button" className="setup-mode" aria-pressed={setupMode === 'offline'}
                  onClick={() => { setSetupMode('offline'); setSaveError(''); }}>
                  <WorkspaceIcon name="offline" size={22} />
                  <span><strong>Offline templates</strong><small>Use built-in drafts and workflows without an AI model.</small></span>
                </button>
                <button type="button" className="setup-mode" aria-pressed={setupMode === 'local_ollama'}
                  onClick={() => { setSetupMode('local_ollama'); setSaveError(''); }}>
                  <WorkspaceIcon name="model" size={22} />
                  <span><strong>Local Ollama</strong><small>Generate replies on this computer. Compatibility is unverified.</small></span>
                </button>
              </div>
              {setupMode === 'local_ollama' && (
                <div className="setup-grid">
                  <label>Installed model name<input className="input" value={ollamaModelId} onChange={e => setOllamaModelId(e.target.value)} placeholder="e.g. qwen2.5:7b" /></label>
                  <label>Local server address<input className="input" dir="ltr" value={ollamaBaseUrl} onChange={e => setOllamaBaseUrl(e.target.value)} placeholder={localAddress} /></label>
                  <div className="setup-wide setup-note">
                    Run Ollama with <code>OLLAMA_NO_CLOUD=1</code>. Launching saves your default model. Test it in Connections.
                    {' '}<button type="button" className="setup-link" onClick={() => onOpenExternal('https://ollama.com/download')}>Get Ollama ↗</button>
                  </div>
                </div>
              )}
              <details className="setup-exchange">
                <summary>Colab file preferences <span>Optional</span></summary>
                <p className="setup-note">This preview only exchanges JSON files. These labels stay on this device. There is no Google sign-in or live connection.</p>
                <div className="setup-grid">
                  <label>Account label<input className="input" value={colabEmail} onChange={e => setColabEmail(e.target.value)} /></label>
                  <label>Runtime preference<select className="select" value={colabRuntime} onChange={e => setColabRuntime(e.target.value as typeof colabRuntime)}>
                    <option value="cpu">CPU</option><option value="t4">Tesla T4 GPU</option><option value="l4">NVIDIA L4 GPU</option>
                  </select></label>
                  <button type="button" className="setup-link" onClick={() => onOpenExternal('https://colab.research.google.com/')}>Open Colab in browser ↗</button>
                </div>
              </details>
              <p className="setup-note">Add API models or sign in to Codex later in Connections.</p>
            </>
          )}
          {saveError && <div ref={alert} role="alert" tabIndex={-1} className="setup-error">{saveError}</div>}
          <footer className="setup-actions">
            {step === 0 ? (
              <button type="button" className="setup-link" disabled={busy} onClick={() => void saveStep(true)}>
                {companyName.trim() || companyDescription.trim() ? 'Save and open workspace' : 'Skip setup'}
              </button>
            ) : (
              <span><WorkspaceIcon name="locks" size={14} /> Saved on this device</span>
            )}
            <button className="btn btn-primary" type="submit" disabled={busy}>
              {busy ? 'Saving…' : step === 0 ? 'Continue' : 'Launch Nexora'} <WorkspaceIcon name="next" />
            </button>
          </footer>
        </form>
      </section>
    </main>
  );
};
