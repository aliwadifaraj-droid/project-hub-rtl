import { Bell, BellOff, Loader2 } from "lucide-react";
import { usePushNotifications } from "@/hooks/use-push-notifications";

export function HarajPushButton() {
  const { status, errorMsg, subscribe, unsubscribe } = usePushNotifications();

  if (status === "unsupported" || status === "unsupported-ios-safari") return null;

  const isBusy = status === "subscribing" || status === "unsubscribing";
  const isSubscribed = status === "subscribed";
  const label = isSubscribed ? "إيقاف الإشعارات" : "تفعيل الإشعارات";

  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={isSubscribed ? unsubscribe : subscribe}
        disabled={isBusy || status === "denied"}
        aria-label={label}
        title={errorMsg ?? label}
        className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-2 text-xs font-medium text-muted-foreground transition hover:bg-secondary hover:text-foreground disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : isSubscribed ? <BellOff className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
        <span>{label}</span>
      </button>
      {errorMsg ? <span className="sr-only">{errorMsg}</span> : null}
    </div>
  );
}
