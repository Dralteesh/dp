import { usePlanner } from "@/store/usePlanner";
import { usePlaces } from "@/store/usePlaces";
import { useToast } from "@/store/useToast";
import { warn } from "@/lib/haptics";

/** حذف فوري مع إشعار «تراجع» (بدل مربع حوار تأكيد): استعادة العنصر نفسه بمعرّفه */
export function deleteTaskWithUndo(id: string) {
  const st = usePlanner.getState();
  const item = st.tasks.find((t) => t.id === id);
  if (!item) return;
  st.removeTask(id);
  warn();
  useToast.getState().show("حُذفت المهمة", {
    tone: "warn",
    action: { label: "تراجع", onPress: () => usePlanner.setState((s) => (s.tasks.some((t) => t.id === id) ? s : { tasks: [item, ...s.tasks] })) },
  });
}

export function deleteEventWithUndo(id: string) {
  const st = usePlanner.getState();
  const item = st.events.find((e) => e.id === id);
  if (!item) return;
  st.removeEvent(id);
  warn();
  useToast.getState().show("حُذف الحدث", {
    tone: "warn",
    action: { label: "تراجع", onPress: () => usePlanner.setState((s) => (s.events.some((e) => e.id === id) ? s : { events: [item, ...s.events] })) },
  });
}

export function deletePlaceWithUndo(id: string) {
  const st = usePlaces.getState();
  const item = st.places.find((p) => p.id === id);
  if (!item) return;
  st.removePlace(id);
  warn();
  useToast.getState().show("حُذف المكان", {
    tone: "warn",
    action: { label: "تراجع", onPress: () => usePlaces.setState((s) => (s.places.some((p) => p.id === id) ? s : { places: [item, ...s.places] })) },
  });
}

export function deleteTrackWithUndo(id: string) {
  const st = usePlaces.getState();
  const item = st.tracks.find((t) => t.id === id);
  if (!item) return;
  st.removeTrack(id);
  warn();
  useToast.getState().show("حُذف المسار", {
    tone: "warn",
    action: { label: "تراجع", onPress: () => usePlaces.setState((s) => (s.tracks.some((t) => t.id === id) ? s : { tracks: [item, ...s.tracks] })) },
  });
}
