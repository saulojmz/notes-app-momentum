import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Bell, Camera, ChevronRight, Coffee, Landmark, Laptop, Map as MapIcon, MapPin, Phone, Ruler, Settings, Share, ShieldCheck, Ticket, UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { BottomSheet, Chip, ChipRow, SmartImage } from "@/components/kit";
import { dayIndexOn, daysUntil, formatRange, tripStatus, useInbox, useTripSchedule, type InboxItem, type TripStatus } from "@/features/trips";
import type { PlannedTrip } from "@/features/planner/types";
import { useGuideBookings } from "@/hooks/useGuideBookings";
import { useSavedLandmarks } from "@/hooks/useSavedLandmarks";
import { storage } from "@/lib/storage";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const KIND_ICON: Record<InboxItem["kind"], LucideIcon> = {
  place: MapPin,
  food: UtensilsCrossed,
  cafe: Coffee,
  event: Ticket,
  landmark: Landmark,
};

type Filter = "all" | "upcoming" | "past" | "wishlist";
const FILTERS: { value: Filter; label: string; match: (s: TripStatus) => boolean }[] = [
  { value: "all", label: "All trips", match: () => true },
  { value: "upcoming", label: "Now and next", match: (s) => s === "now" || s === "upcoming" },
  { value: "past", label: "Been there", match: (s) => s === "past" },
  { value: "wishlist", label: "Someday", match: (s) => s === "unscheduled" },
];

/** Varied card heights give the board its rhythm; the trip on now is always the tallest. */
const SHAPES = ["aspect-[4/5]", "aspect-[3/4]", "aspect-square", "aspect-[2/3]", "aspect-[4/5]", "aspect-[5/6]"];

const RANK: Record<TripStatus, number> = { now: 0, upcoming: 1, unscheduled: 2, past: 3 };

const pillFor = (t: PlannedTrip) => {
  const s = tripStatus(t);
  if (s === "now") return `Now · day ${dayIndexOn(t) + 1} of ${t.days.length}`;
  if (s === "upcoming") return `In ${daysUntil(t)} days`;
  return null;
};

const metaFor = (t: PlannedTrip) => {
  const range = formatRange(t);
  const year = t.startDate && tripStatus(t) === "past" ? ` ${t.startDate.slice(0, 4)}` : "";
  return [range ? `${range}${year}` : "No dates yet", `${t.days.length} days`].join(" · ");
};

const TripPin = ({ trip, shape, onOpen }: { trip: PlannedTrip; shape: string; onOpen: () => void }) => {
  const pill = pillFor(trip);
  const now = tripStatus(trip) === "now";
  return (
    <button type="button" onClick={onOpen} className="group mb-4 block w-full break-inside-avoid text-left">
      <div className={cn("relative overflow-hidden rounded-2xl bg-secondary", shape)}>
        <SmartImage src={trip.imageUrl} alt="" className="absolute inset-0 h-full w-full object-cover transition-opacity group-hover:opacity-90" />
        {pill && (
          <span className={cn("absolute left-2.5 top-2.5 rounded-[var(--radius-chip)] px-2 py-1 text-xs font-medium tabular-nums", now ? "bg-primary text-primary-foreground" : "bg-card text-foreground")}>
            {pill}
          </span>
        )}
      </div>
      <p className="mt-2 px-0.5 text-[15px] font-medium leading-snug">{trip.title}</p>
      <p className="meta mt-0.5 px-0.5 tabular-nums">{metaFor(trip)}</p>
    </button>
  );
};

const ProfilePage = () => {
  const navigate = useNavigate();
  const [profile, setProfile] = useState({ name: "Alex Turner", username: "alex_turner", bio: "Solo traveler, one city at a time" });
  const [editOpen, setEditOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [form, setForm] = useState(profile);
  const [filter, setFilter] = useState<Filter>("all");
  const [prefs, setPrefs] = useState(() => storage.get("ventura_prefs", { notify: true, shareLive: true }));
  const { saved } = useTripSchedule();
  const { items: inbox } = useInbox();
  const { savedLandmarks } = useSavedLandmarks();
  const { bookings } = useGuideBookings();

  useEffect(() => {
    const stored = storage.get<typeof profile | null>("ventura_profile", null);
    if (stored) {
      setProfile(stored);
      setForm(stored);
    }
  }, []);

  const setPref = (key: keyof typeof prefs, value: boolean) => {
    const next = { ...prefs, [key]: value };
    setPrefs(next);
    storage.set("ventura_prefs", next);
  };

  const initials = profile.name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .slice(0, 2);

  // Now first, then soonest upcoming, then someday, then most recent past.
  const trips = [...saved].sort((a, b) => {
    const byStatus = RANK[tripStatus(a)] - RANK[tripStatus(b)];
    if (byStatus) return byStatus;
    const [x, y] = [a.startDate ?? "", b.startDate ?? ""];
    return tripStatus(a) === "upcoming" ? x.localeCompare(y) : y.localeCompare(x);
  });
  const shown = trips.filter((t) => FILTERS.find((f) => f.value === filter)!.match(tripStatus(t)));
  const cities = new Set(saved.map((t) => t.destinationName)).size;
  const open = (t: PlannedTrip) => navigate(tripStatus(t) === "now" ? "/today" : `/itinerary/${t.id}`);

  const settings: { icon: LucideIcon; label: string; detail?: string; pref?: keyof typeof prefs }[] = [
    { icon: Bell, label: "Trip reminders", pref: "notify" },
    { icon: ShieldCheck, label: "Share live location with my guide", pref: "shareLive" },
    { icon: Phone, label: "Emergency contact", detail: "Add" },
    { icon: Ruler, label: "Distances", detail: "Kilometres" },
  ];

  return (
    <div className="pt-safe mx-auto min-h-screen max-w-2xl px-5">
      <header className="flex items-center gap-3 pt-6">
        <Avatar className="h-11 w-11">
          <AvatarFallback className="bg-ink text-sm font-medium text-ink-foreground">{initials}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-medium">{profile.name}</p>
          <p className="meta truncate">@{profile.username}</p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Share profile"
          onClick={() => {
            navigator.clipboard?.writeText(`https://ventura.app/@${profile.username}`).catch(() => undefined);
            toast.success("Profile link copied");
          }}
        >
          <Share className="!size-5" />
        </Button>
        <Button variant="ghost" size="icon" aria-label="Profile and settings" onClick={() => setSheetOpen(true)}>
          <Settings className="!size-5" />
        </Button>
      </header>

      <div className="pb-8 pt-7">
        <h1 className="text-display text-[30px]">Your trips</h1>
        <p className="meta mt-1 tabular-nums">
          {saved.length} trips · {cities} cities · {savedLandmarks.length} discoveries
        </p>

        <ChipRow className="mt-5">
          {FILTERS.map((f) => (
            <Chip key={f.value} size="sm" selected={filter === f.value} onClick={() => setFilter(f.value)}>
              {f.label}
            </Chip>
          ))}
        </ChipRow>

        <div className="mt-5 columns-2 gap-3">
          {shown.map((t, i) => (
            <TripPin key={t.id} trip={t} shape={tripStatus(t) === "now" ? "aspect-[3/5]" : SHAPES[i % SHAPES.length]} onOpen={() => open(t)} />
          ))}
          <div className="mb-4 flex aspect-[4/5] break-inside-avoid flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-input px-4 text-center">
            <Laptop className="h-5 w-5 text-muted-foreground" strokeWidth={1.5} />
            <p className="text-[13px] text-muted-foreground">Plan your next trip on Ventura for desktop</p>
          </div>
        </div>
        {!shown.length && <p className="rounded-xl bg-secondary px-4 py-3 text-[13px] text-muted-foreground">No trips here yet</p>}
      </div>

      {/* Everything that isn't a trip lives one tap away. */}
      <BottomSheet open={sheetOpen} onClose={() => setSheetOpen(false)} label="Profile and settings">
        <div className="pb-safe space-y-7 px-5 pb-6 pt-2">
          <div className="space-y-3">
            <p className="text-[15px] leading-relaxed text-foreground/85">{profile.bio}</p>
            <Button
              variant="outline"
              className="w-full"
              onClick={() => {
                setSheetOpen(false);
                setEditOpen(true);
              }}
            >
              Edit profile
            </Button>
          </div>

          <section className="space-y-2.5">
            <div className="flex items-baseline justify-between px-0.5">
              <h2 className="eyebrow">Saved for later</h2>
              <span className="meta tabular-nums">{inbox.length}</span>
            </div>
            {inbox.length ? (
              <div className="surface divide-y divide-border overflow-hidden p-0">
                {inbox.map((item) => {
                  const Icon = KIND_ICON[item.kind];
                  return (
                    <div key={item.id} className="flex items-center gap-3 px-4 py-2.5">
                      {item.image ? (
                        <SmartImage src={item.image} alt="" className="h-9 w-9 shrink-0 rounded-lg object-cover" />
                      ) : (
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-secondary text-muted-foreground">
                          <Icon className="h-4 w-4" strokeWidth={1.5} />
                        </span>
                      )}
                      <span className="min-w-0 flex-1 truncate text-sm">{item.name}</span>
                    </div>
                  );
                })}
                <p className="flex items-center gap-2 bg-secondary/50 px-4 py-2.5 text-xs text-muted-foreground">
                  <Laptop className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                  Sort these into a trip on Ventura for desktop
                </p>
              </div>
            ) : (
              <p className="rounded-xl bg-secondary px-4 py-3 text-[13px] text-muted-foreground">Places you save from the map or camera show up here</p>
            )}
          </section>

          <section className="space-y-2.5">
            <h2 className="eyebrow px-0.5">Collections</h2>
            <div className="surface divide-y divide-border overflow-hidden p-0">
              {[
                { icon: Camera, title: "Discoveries", detail: `${savedLandmarks.length} landmarks`, to: () => navigate("/camera", { state: { view: "saved" } }) },
                { icon: Ticket, title: "Guide bookings", detail: `${bookings.length} booked`, to: () => navigate("/guides") },
                { icon: MapIcon, title: "Shared itineraries", detail: "Published from desktop", to: () => toast("Publish itineraries from Ventura for desktop") },
              ].map(({ icon: Icon, title, detail, to }) => (
                <button key={title} type="button" onClick={to} className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-secondary/60">
                  <Icon className="h-[18px] w-[18px] shrink-0 text-muted-foreground" strokeWidth={1.5} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px]">{title}</span>
                    <span className="meta block">{detail}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                </button>
              ))}
            </div>
          </section>

          <section className="space-y-2.5">
            <h2 className="eyebrow px-0.5">Settings</h2>
            <div className="surface divide-y divide-border overflow-hidden p-0">
              {settings.map(({ icon: Icon, label, detail, pref }) => (
                <div key={label} className="flex items-center gap-3 px-4 py-3">
                  <Icon className="h-[18px] w-[18px] shrink-0 text-muted-foreground" strokeWidth={1.5} />
                  <span className="min-w-0 flex-1 text-[15px]">{label}</span>
                  {pref ? (
                    <Switch checked={prefs[pref]} onCheckedChange={(v) => setPref(pref, v)} aria-label={label} />
                  ) : (
                    <button type="button" onClick={() => toast(`${label} is coming soon`)} className="flex items-center gap-1 text-[13px] text-muted-foreground">
                      {detail}
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        </div>
      </BottomSheet>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit profile</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {(["name", "username"] as const).map((k) => (
              <div key={k} className="space-y-2">
                <Label htmlFor={k} className="capitalize">
                  {k}
                </Label>
                <Input id={k} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
              </div>
            ))}
            <div className="space-y-2">
              <Label htmlFor="bio">Bio</Label>
              <Textarea id="bio" rows={3} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                storage.set("ventura_profile", form);
                setProfile(form);
                setEditOpen(false);
                toast.success("Profile updated");
              }}
            >
              Save changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default ProfilePage;
