import { Loader2, Smartphone, SmartphoneOff } from "lucide-react";
import { usePushNotifications } from "@/hooks/use-push-notifications";

export function HarajPushButton() {
  const { status, errorMsg, subscribe, unsubscribe } = usePushNotifications();

  if (status === "unsupported" || status === "unsupported-ios-safari") return null;

  const isBusy = status === "subscribing" || status === "unsubscribing";
  const isSubscribed = status === "subscribed";
  const label = isSubscribed ? "إيقاف إشعارات الموقع" : "تفعيل إشعارات الموقع";

  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={isSubscribed ? unsubscribe : subscribe}
        disabled={isBusy || status === "denied"}
        aria-label={label}
        title={errorMsg ?? label}
        className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/50 bg-amber-500/10 px-2.5 py-2 text-xs font-semibold text-amber-800 transition hover:bg-amber-500/20 dark:text-amber-200 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : isSubscribed ? <SmartphoneOff className="h-4 w-4" /> : <Smartphone className="h-4 w-4" />}
        <span>{label}</span>
      </button>
      {errorMsg ? <span className="sr-only">{errorMsg}</span> : null}
    </div>
  );
}
