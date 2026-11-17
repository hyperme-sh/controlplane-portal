import { FeedbackForm } from "@/components/feedback-form";
import { BrowserCrashConsentPanel } from "@/components/browser-crash-consent";
export const metadata={title:"Send feedback"};
export default function FeedbackPage(){return <main className="mx-auto max-w-2xl space-y-6 px-6 py-10"><h1 className="text-2xl font-semibold">Send feedback</h1><FeedbackForm/><BrowserCrashConsentPanel/></main>;}
