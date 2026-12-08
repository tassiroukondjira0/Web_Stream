"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, Check, X } from "lucide-react";

interface Notification {
  id: string;
  title: string;
  message: string;
  link: string | null;
  read: boolean;
  type: string;
  createdAt: string;
}

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(false);
  const [expandedNotificationId, setExpandedNotificationId] = useState<string | null>(null);
  const isFetching = useRef(false);
  const fetchQueued = useRef(false);
  const fetchNotificationsRef = useRef<(showLoading?: boolean) => Promise<void>>(async () => {});

  const fetchNotifications = useCallback(async (showLoading = false) => {
    if (isFetching.current) {
      fetchQueued.current = true;
      return;
    }
    isFetching.current = true;
    if (showLoading) setLoading(true);

    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setNotifications(data.notifications || []);
        setUnread(data.unread || 0);
      } else if (res.status === 401) {
        setNotifications([]);
        setUnread(0);
      }
    } catch {
      // ignore
    } finally {
      if (showLoading) setLoading(false);
      isFetching.current = false;
      if (fetchQueued.current) {
        fetchQueued.current = false;
        setTimeout(() => void fetchNotificationsRef.current(), 0);
      }
    }
  }, []);

  useEffect(() => {
    fetchNotificationsRef.current = fetchNotifications;
  }, [fetchNotifications]);

  useEffect(() => {
    let disposed = false;
    let socket: WebSocket | null = null;
    let reconnectTimeout: ReturnType<typeof setTimeout> | null = null;
    let fallbackInterval: ReturnType<typeof setInterval> | null = null;
    let reconnectAttempt = 0;
    let socketReady = false;
    let authenticationRejected = false;
    let connecting = false;

    const refreshWhenVisible = (showLoading = false) => {
      if (document.visibilityState === "visible") void fetchNotifications(showLoading);
    };
    const stopFallback = () => {
      if (!fallbackInterval) return;
      clearInterval(fallbackInterval);
      fallbackInterval = null;
    };
    const startFallback = () => {
      if (fallbackInterval || disposed) return;
      fallbackInterval = setInterval(() => refreshWhenVisible(), 60000);
    };
    const scheduleReconnect = () => {
      if (disposed || authenticationRejected || document.visibilityState !== "visible" || reconnectTimeout) return;
      const delay = Math.min(30000, 1000 * 2 ** Math.min(reconnectAttempt, 5));
      reconnectAttempt += 1;
      reconnectTimeout = setTimeout(() => {
        reconnectTimeout = null;
        void connect();
      }, delay + Math.random() * 500);
    };
    const connect = async () => {
      if (disposed || authenticationRejected || connecting || socket || document.visibilityState !== "visible") return;
      connecting = true;
      try {
        const response = await fetch("/api/notifications/socket-token", {
          method: "POST",
          cache: "no-store",
        });
        if (response.status === 401) {
          authenticationRejected = true;
          stopFallback();
          return;
        }
        if (!response.ok) throw new Error("Jeton WebSocket indisponible.");
        const credentials = await response.json();
        if (
          disposed ||
          document.visibilityState !== "visible" ||
          typeof credentials.socketUrl !== "string" ||
          typeof credentials.ticket !== "string"
        ) {
          if (!disposed) scheduleReconnect();
          return;
        }

        const client = new WebSocket(credentials.socketUrl);
        socket = client;
        client.onopen = () => {
          if (disposed) {
            client.close();
            return;
          }
          client.send(JSON.stringify({ type: "authenticate", ticket: credentials.ticket }));
        };
        client.onmessage = (event) => {
          try {
            const payload = JSON.parse(String(event.data)) as { type?: string };
            if (payload.type === "ready") {
              socketReady = true;
              reconnectAttempt = 0;
              stopFallback();
              refreshWhenVisible();
            } else if (payload.type === "notifications.updated" && socketReady) {
              refreshWhenVisible();
            }
          } catch {
            // Ignore malformed socket messages.
          }
        };
        client.onerror = () => client.close();
        client.onclose = () => {
          if (socket === client) socket = null;
          socketReady = false;
          startFallback();
          scheduleReconnect();
        };
      } catch {
        startFallback();
        scheduleReconnect();
      } finally {
        connecting = false;
      }
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        authenticationRejected = false;
        refreshWhenVisible();
        if (!socket) void connect();
      } else if (socket) {
        const client = socket;
        socket = null;
        client.close();
      }
    };

    const initialRefreshTimeout = setTimeout(() => {
      if (!disposed) void fetchNotifications(true);
    }, 0);
    startFallback();
    void connect();
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", handleVisibilityChange);
    return () => {
      disposed = true;
      clearTimeout(initialRefreshTimeout);
      stopFallback();
      if (reconnectTimeout) clearTimeout(reconnectTimeout);
      socket?.close();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", handleVisibilityChange);
    };
  }, [fetchNotifications]);

  const markAllRead = async () => {
    try {
      await fetch("/api/notifications/read", { method: "POST" });
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnread(0);
    } catch {
      // ignore
    }
  };

  const markOneRead = async (id: string) => {
    try {
      await fetch("/api/notifications/read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
      setUnread((prev) => Math.max(0, prev - 1));
    } catch {
      // ignore
    }
  };

  const formatDate = (date: string) => {
    const d = new Date(date);
    const now = new Date();
    const diff = Math.floor((now.getTime() - d.getTime()) / 1000);
    if (diff < 60) return "À l'instant";
    if (diff < 3600) return `Il y a ${Math.floor(diff / 60)} min`;
    if (diff < 86400) return `Il y a ${Math.floor(diff / 3600)} h`;
    return d.toLocaleDateString("fr-FR");
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          void fetchNotifications();
        }}
        className="relative flex h-10 w-10 items-center justify-center rounded-lg text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-white"
        aria-label="Notifications"
      >
        <Bell className="h-5 w-5" />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-violet-500 text-[10px] font-bold text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-12 z-50 w-80 overflow-hidden rounded-2xl border border-white/10 bg-zinc-950 shadow-2xl sm:w-96">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <h3 className="text-sm font-semibold text-white">Notifications</h3>
              <div className="flex items-center gap-2">
                {unread > 0 && (
                  <button
                    onClick={markAllRead}
                    className="text-xs text-violet-400 hover:text-violet-300"
                  >
                    Tout marquer lu
                  </button>
                )}
                <button onClick={() => setOpen(false)} className="text-zinc-400 hover:text-white">
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="max-h-96 overflow-y-auto">
              {loading && notifications.length === 0 ? (
                <div className="p-4 text-center text-xs text-zinc-400">Chargement...</div>
              ) : notifications.length === 0 ? (
                <div className="p-4 text-center text-xs text-zinc-400">Aucune notification</div>
              ) : (
                notifications.map((notif) => (
                  <div key={notif.id} className={`border-b border-white/5 p-3 transition-colors hover:bg-white/5 ${!notif.read ? "bg-violet-500/5" : ""}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1">
                        <button
                          type="button"
                          aria-expanded={expandedNotificationId === notif.id}
                          onClick={() => {
                            setExpandedNotificationId((current) => current === notif.id ? null : notif.id);
                            if (!notif.read) void markOneRead(notif.id);
                          }}
                          className="block w-full text-left"
                        >
                          <p className="text-sm font-medium text-white">{notif.title}</p>
                          <p className={`mt-1 text-xs text-zinc-400 whitespace-pre-wrap break-words ${expandedNotificationId === notif.id ? "" : "line-clamp-2"}`}>
                            {notif.message}
                          </p>
                          <span className="mt-1 inline-block text-[11px] text-violet-400">
                            {expandedNotificationId === notif.id ? "Réduire" : "Lire le message"}
                          </span>
                        </button>
                        {expandedNotificationId === notif.id && notif.link && (
                          <Link
                            href={notif.link}
                            onClick={() => setOpen(false)}
                            className="mt-2 inline-block text-xs font-medium text-violet-300 hover:text-violet-200"
                          >
                            Ouvrir le lien
                          </Link>
                        )}
                        <p className="mt-2 text-[10px] text-zinc-500">{formatDate(notif.createdAt)}</p>
                      </div>
                      {!notif.read && (
                        <button
                          onClick={() => markOneRead(notif.id)}
                          className="text-violet-400 hover:text-violet-300"
                          title="Marquer comme lu"
                        >
                          <Check className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
