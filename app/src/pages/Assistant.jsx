import AssistantChat from '../components/AssistantChat.jsx'
import { AiConsentCard, PageHeader, useUi } from '../components/ui.jsx'

// Der Planum-Assistent als eigene Seite: allgemeiner Gesprächsfaden für die ganze App.
// Ohne KI-Einwilligung zeigt die Seite zuerst die Einwilligung (App Review 5.1.2(i)).
export default function Assistant() {
  const ui = useUi()
  return (
    <div className="min-h-screen bg-paper">
      <div className="max-w-md mx-auto">
        <PageHeader title="Assistent" back />
        {ui.aiConsent ? <AssistantChat /> : <div className="px-4 pb-10"><AiConsentCard /></div>}
      </div>
    </div>
  )
}
