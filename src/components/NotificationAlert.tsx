"use client";

import { useEffect, useRef, useState } from 'react';
import { Bell, CheckCircle2, TriangleAlert, XCircle } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { LocalizedText } from '@/components/LanguageProvider';
import { useNotificationsStore, type Notification } from '@/hooks/use-notifications-store';

const ANNOUNCED_STORAGE_KEY = 'planner_notifications_announced';

const NOTIFICATION_ICONS = {
  info: Bell,
  warning: TriangleAlert,
  success: CheckCircle2,
  error: XCircle,
} as const;

export function NotificationAlert({ userId }: { userId: string }) {
  const { notifications, hasLoadedSuccessfully } = useNotificationsStore(userId);
  const [activeNotification, setActiveNotification] = useState<Notification | null>(null);
  const [pendingNotifications, setPendingNotifications] = useState<Notification[]>([]);
  const seenIds = useRef(new Set<string>());
  const announcedIds = useRef(new Set<string>());
  const initialized = useRef(false);

  useEffect(() => {
    if (!hasLoadedSuccessfully) return;

    if (!initialized.current) {
      try {
        const stored = localStorage.getItem(`${ANNOUNCED_STORAGE_KEY}:${userId}`);
        const parsed: unknown = stored ? JSON.parse(stored) : [];
        if (Array.isArray(parsed)) {
          announcedIds.current = new Set(parsed.filter((id): id is string => typeof id === 'string'));
        }
      } catch (error) {
        console.warn('[Notifications] No se pudieron cargar las notificaciones ya anunciadas', error);
      }

      notifications.forEach(({ id }) => seenIds.current.add(id));
      initialized.current = true;
      return;
    }

    const newNotifications = notifications.filter(
      ({ id }) => !seenIds.current.has(id) && !announcedIds.current.has(id),
    );
    if (newNotifications.length === 0) return;

    notifications.forEach(({ id }) => seenIds.current.add(id));
    newNotifications.forEach(({ id }) => announcedIds.current.add(id));
    try {
      localStorage.setItem(
        `${ANNOUNCED_STORAGE_KEY}:${userId}`,
        JSON.stringify(Array.from(announcedIds.current).slice(-200)),
      );
    } catch (error) {
      console.warn('[Notifications] No se pudieron guardar las notificaciones anunciadas', error);
    }

    setPendingNotifications((previous) => [...previous, ...newNotifications]);
  }, [hasLoadedSuccessfully, notifications, userId]);

  useEffect(() => {
    if (activeNotification || pendingNotifications.length === 0) return;
    setActiveNotification(pendingNotifications[0]);
    setPendingNotifications((previous) => previous.slice(1));
  }, [activeNotification, pendingNotifications]);

  const dismissNotification = () => setActiveNotification(null);
  const Icon = activeNotification ? NOTIFICATION_ICONS[activeNotification.type] ?? Bell : Bell;

  return (
    <Dialog
      open={activeNotification !== null}
      onOpenChange={(open) => {
        if (!open) dismissNotification();
      }}
    >
      <DialogContent className="z-[120] max-w-md rounded-3xl border-slate-200 p-7 text-center shadow-2xl">
        <DialogHeader className="items-center gap-3 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-blue-50 text-blue-600">
            <Icon className="h-8 w-8" aria-hidden="true" />
          </div>
          <DialogTitle className="text-xl font-black text-slate-900">
            {activeNotification?.title || <LocalizedText text={"Nueva notificación"} />}
          </DialogTitle>
          <DialogDescription className="whitespace-pre-wrap text-sm leading-6 text-slate-600">
            {activeNotification?.message}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="justify-center sm:justify-center">
          <Button type="button" onClick={dismissNotification} className="min-w-32 rounded-full font-bold">
            <LocalizedText text={"Entendido"} />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
