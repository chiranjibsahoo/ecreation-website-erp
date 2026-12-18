package in.ecreation.messenger;

import android.app.AppOpsManager;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStats;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.os.PowerManager;
import android.os.Process;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import org.json.JSONObject;

/**
 * Shared Android UsageEvents tracker used by both MainActivity (foreground)
 * and BackgroundSyncService (24/7 background) to report the exact live open app
 * (Snapchat, Instagram, YouTube, WhatsApp, etc.) with Start Time, End Time & Duration.
 */
public class UsageTracker {
    private static final int EVENT_SCREEN_NON_INTERACTIVE = 16;
    private static final int EVENT_KEYGUARD_SHOWN = 17;
    private static final int EVENT_ACTIVITY_STOPPED = 23;
    private static final int EVENT_ACTIVITY_DESTROYED = 24;

    private static boolean isLauncherPkg(String pkg) {
        if (pkg == null || pkg.length() == 0) return false;
        String p = pkg.toLowerCase();
        return p.contains("launcher")
                || p.equals("com.miui.home")
                || p.equals("com.sec.android.app.launcher")
                || p.equals("com.oppo.launcher")
                || p.equals("com.bbk.launcher2")
                || p.equals("com.huawei.android.launcher");
    }

    public static boolean hasUsageStatsAccess(Context ctx) {
        try {
            AppOpsManager appOps = (AppOpsManager) ctx.getSystemService(Context.APP_OPS_SERVICE);
            if (appOps == null) return false;
            int mode = appOps.checkOpNoThrow(
                    AppOpsManager.OPSTR_GET_USAGE_STATS,
                    Process.myUid(),
                    ctx.getPackageName()
            );
            return mode == AppOpsManager.MODE_ALLOWED;
        } catch (Exception e) {
            return false;
        }
    }

    public static String mapPackageToFriendlyName(String pkg) {
        if (pkg == null) return null;
        String p = pkg.toLowerCase();
        if (p.contains("instagram")) return "Instagram";
        if (p.contains("youtube")) return "YouTube";
        if (p.contains("facebook.katana") || p.contains("facebook.lite") || p.contains("facebook.orca")) return "Facebook";
        if (p.contains("whatsapp")) return "WhatsApp";
        if (p.contains("snapchat")) return "Snapchat";
        if (p.contains("telegram")) return "Telegram";
        if (p.contains("twitter") || p.equals("com.x.android")) return "X (Twitter)";
        if (p.contains("chrome")) return "Chrome";
        if (p.contains("musically") || p.contains("tiktok")) return "TikTok";
        if (p.contains("moj") || p.contains("sharechat")) return "Moj / ShareChat";
        if (p.contains("josh")) return "Josh";
        if (p.contains("netflix")) return "Netflix";
        if (p.contains("hotstar") || p.contains("jio.media")) return "Hotstar / JioCinema";
        if (p.contains("in.ecreation.messenger")) return "SecureComm";
        if (p.contains("pubg") || p.contains("bgmi")) return "BGMI / PUBG";
        if (p.contains("freefire")) return "Free Fire";
        if (p.contains("roblox")) return "Roblox";
        if (p.contains("supercell")) return "Supercell Games";
        if (p.contains("discord")) return "Discord";
        if (p.contains("reddit")) return "Reddit";
        if (p.contains("pinterest")) return "Pinterest";
        if (p.contains("spotify")) return "Spotify";
        if (p.contains("amazon.avod") || p.contains("primevideo")) return "Prime Video";
        if (p.contains("phonepe")) return "PhonePe";
        if (p.contains("paytm")) return "Paytm";
        if (p.contains("paisa") || p.contains("nbu.paisa")) return "Google Pay";
        if (p.contains("flipkart")) return "Flipkart";
        if (p.contains("amazon.mshop")) return "Amazon Shopping";
        if (p.contains("meesho")) return "Meesho";
        if (p.contains("swiggy")) return "Swiggy";
        if (p.contains("zomato")) return "Zomato";
        if (p.contains("ixigo")) return "Ixigo";
        if (p.contains("makemytrip")) return "MakeMyTrip";
        if (p.contains("irctc")) return "IRCTC";
        if (p.contains("uber")) return "Uber";
        if (p.contains("olacabs")) return "Ola";
        if (p.contains("rapido")) return "Rapido";
        if (p.contains("blinkit") || p.contains("grofers")) return "Blinkit";
        if (p.contains("zepto")) return "Zepto";
        if (p.contains("myntra")) return "Myntra";
        if (p.contains("nykaa")) return "Nykaa";
        if (p.contains("penpencil") || p.contains("physicswallah")) return "Physics Wallah";
        if (p.contains("unacademy")) return "Unacademy";
        if (p.contains("openai.chatgpt")) return "ChatGPT";
        if (p.contains("mxtech.videoplayer")) return "MX Player";
        if (p.contains("ludo")) return "Ludo King";
        if (p.contains("subwaysurf")) return "Subway Surfers";
        if (p.contains("canva")) return "Canva";
        if (p.contains("lemon.lvoverseas") || p.contains("capcut")) return "CapCut";
        if (p.contains("google.android.gm")) return "Gmail";
        if (p.contains("apps.maps")) return "Google Maps";
        if (p.contains("android.vending")) return "Play Store";
        if (p.contains("gallery") || p.contains("apps.photos")) return "Photos / Gallery";
        if (p.contains("camera")) return "Camera";
        if (p.contains("dialer") || p.contains("telecom")) return "Phone / Calls";
        if (p.contains("messaging") || p.contains("mms")) return "Messages";
        if (p.contains("android.settings")) return "Phone Settings";
        if (p.contains("googlequicksearchbox")) return "Google Search";
        return null;
    }

    public static String resolveRealAppLabel(Context ctx, String pkg) {
        String known = mapPackageToFriendlyName(pkg);
        if (known != null) return known;
        if (pkg == null) return "Unknown App";
        try {
            PackageManager pm = ctx.getPackageManager();
            ApplicationInfo info = pm.getApplicationInfo(pkg, 0);
            CharSequence label = pm.getApplicationLabel(info);
            if (label != null && label.length() > 0) {
                String clean = label.toString().replaceAll("[\\\\\"\\n\\r\\t\\u0000-\\u001F]", " ").replaceAll("\\s+", " ").trim();
                if (clean.length() > 0) return clean;
            }
        } catch (Exception ignored) {
        }
        int dot = pkg.lastIndexOf('.');
        String tail = dot >= 0 && dot + 1 < pkg.length() ? pkg.substring(dot + 1) : pkg;
        if (tail.length() == 0) return pkg;
        return tail.substring(0, 1).toUpperCase() + tail.substring(1);
    }

    public static boolean isSystemNoisePkg(String pkg) {
        if (pkg == null || pkg.length() == 0) return true;
        String p = pkg.toLowerCase();
        return p.contains("launcher")
                || p.equals("com.miui.home")
                || p.equals("com.miui.securitycenter")
                || p.equals("com.lbe.security.miui")
                || p.equals("com.coloros.safecenter")
                || p.equals("com.oplus.safecenter")
                || p.equals("com.iqoo.secure")
                || p.equals("com.vivo.permissionmanager")
                || p.equals("com.android.systemui")
                || p.equals("com.android.packageinstaller")
                || p.equals("com.google.android.packageinstaller")
                || p.equals("com.google.android.gms")
                || p.equals("android")
                || p.contains("inputmethod")
                || p.contains("honeyboard")
                || p.contains("gboard")
                || p.contains("swiftkey")
                || p.contains("wellbeing")
                || p.contains("permissioncontroller");
    }

    public static String collectDailySocialUsageJson(Context ctx, boolean includeSecureCommFloor) {
        try {
            if (!hasUsageStatsAccess(ctx)) {
                return "{\"permissionRequired\":true,\"totalScreenMinutes\":0,\"appBreakdown\":{},\"hourlyBreakdown\":{}}";
            }
            UsageStatsManager usm = (UsageStatsManager) ctx.getSystemService(Context.USAGE_STATS_SERVICE);
            if (usm == null) {
                return "{\"permissionRequired\":false,\"totalScreenMinutes\":0,\"appBreakdown\":{},\"hourlyBreakdown\":{}}";
            }

            Calendar cal = Calendar.getInstance();
            cal.set(Calendar.HOUR_OF_DAY, 0);
            cal.set(Calendar.MINUTE, 0);
            cal.set(Calendar.SECOND, 0);
            cal.set(Calendar.MILLISECOND, 0);
            long start = cal.getTimeInMillis();
            long end = System.currentTimeMillis();

            SimpleDateFormat dateFmt = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
            String todayLocalDate = dateFmt.format(new Date(end));

            Map<String, Long> totalsMs = new HashMap<String, Long>();
            Map<Integer, Map<String, Long>> hourlyMs = new HashMap<Integer, Map<String, Long>>();
            Map<String, Integer> firstOpenMin = new HashMap<String, Integer>();
            Map<String, Integer> lastCloseMin = new HashMap<String, Integer>();
            Map<String, Long> latestStartMsByLabel = new HashMap<String, Long>();
            Map<String, Long> openOnScreenMsByLabel = new HashMap<String, Long>();
            String latestForegroundApp = "";
            long latestFgEventTs = 0L;
            long grandTotalMs = 0L;
            long latestCloseOrHomeTs = 0L;
            long latestHomeFgTs = 0L;
            long latestAnyAppFgTs = 0L;
            long switchWindowCutoff = end - 120000L; // Keep recently-switched background apps live up to 2m unless destroyed/locked/Home-idle
            PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
            boolean screenInteractive = pm == null || pm.isInteractive();

            UsageEvents events = usm.queryEvents(start, end);
            Map<String, Long> activeStart = new HashMap<String, Long>();
            if (events != null) {
                UsageEvents.Event ev = new UsageEvents.Event();
                Calendar tmpCal = Calendar.getInstance();
                while (events.hasNextEvent()) {
                    events.getNextEvent(ev);
                    int type = ev.getEventType();
                    long evTs = ev.getTimeStamp();

                    // When screen turns off / locks, close any active foreground sessions cleanly
                    if (type == EVENT_SCREEN_NON_INTERACTIVE || type == EVENT_KEYGUARD_SHOWN) {
                        if (evTs > latestCloseOrHomeTs) latestCloseOrHomeTs = evTs;
                        for (Map.Entry<String, Long> openEntry : activeStart.entrySet()) {
                            long sTs = openEntry.getValue();
                            if (evTs > sTs) {
                                long dur = evTs - sTs;
                                if (dur >= 3000L && dur <= 14400000L) {
                                    String label = resolveRealAppLabel(ctx, openEntry.getKey());
                                    grandTotalMs += dur;
                                    Long prev = totalsMs.get(label);
                                    totalsMs.put(label, (prev == null ? 0L : prev) + dur);
                                    tmpCal.setTimeInMillis(evTs);
                                    int cMin = tmpCal.get(Calendar.HOUR_OF_DAY) * 60 + tmpCal.get(Calendar.MINUTE);
                                    Integer prevLc = lastCloseMin.get(label);
                                    if (prevLc == null || cMin > prevLc) lastCloseMin.put(label, cMin);
                                    tmpCal.setTimeInMillis(sTs);
                                    int hr = tmpCal.get(Calendar.HOUR_OF_DAY);
                                    Map<String, Long> hrMap = hourlyMs.get(hr);
                                    if (hrMap == null) {
                                        hrMap = new HashMap<String, Long>();
                                        hourlyMs.put(hr, hrMap);
                                    }
                                    Long hrPrev = hrMap.get(label);
                                    hrMap.put(label, (hrPrev == null ? 0L : hrPrev) + dur);
                                }
                            }
                        }
                        activeStart.clear();
                        continue;
                    }

                    String pkg = ev.getPackageName();
                    if (isLauncherPkg(pkg) && type == UsageEvents.Event.MOVE_TO_FOREGROUND) {
                        activeStart.clear();
                        if (evTs > latestCloseOrHomeTs) latestCloseOrHomeTs = evTs;
                        continue;
                    }
                    if (isSystemNoisePkg(pkg)) continue;

                    if (type == UsageEvents.Event.MOVE_TO_FOREGROUND) {
                        activeStart.put(pkg, evTs);
                        String fgLabel = resolveRealAppLabel(ctx, pkg);
                        latestStartMsByLabel.put(fgLabel, evTs);
                        if (evTs >= latestFgEventTs) {
                            latestFgEventTs = evTs;
                            latestForegroundApp = fgLabel;
                        }
                        tmpCal.setTimeInMillis(evTs);
                        int oMin = tmpCal.get(Calendar.HOUR_OF_DAY) * 60 + tmpCal.get(Calendar.MINUTE);
                        Integer prevFo = firstOpenMin.get(fgLabel);
                        if (prevFo == null || oMin < prevFo) {
                            firstOpenMin.put(fgLabel, oMin);
                        }
                    } else if (type == UsageEvents.Event.MOVE_TO_BACKGROUND || type == EVENT_ACTIVITY_STOPPED || type == EVENT_ACTIVITY_DESTROYED) {
                        if (evTs > latestCloseOrHomeTs) latestCloseOrHomeTs = evTs;
                        Long sTs = activeStart.remove(pkg);
                        if (sTs != null && evTs > sTs) {
                            long dur = evTs - sTs;
                            if (dur >= 3000L && dur <= 14400000L) {
                                String label = resolveRealAppLabel(ctx, pkg);
                                grandTotalMs += dur;
                                Long prev = totalsMs.get(label);
                                totalsMs.put(label, (prev == null ? 0L : prev) + dur);

                                tmpCal.setTimeInMillis(evTs);
                                int cMin = tmpCal.get(Calendar.HOUR_OF_DAY) * 60 + tmpCal.get(Calendar.MINUTE);
                                Integer prevLc = lastCloseMin.get(label);
                                if (prevLc == null || cMin > prevLc) {
                                    lastCloseMin.put(label, cMin);
                                }

                                tmpCal.setTimeInMillis(sTs);
                                int hr = tmpCal.get(Calendar.HOUR_OF_DAY);
                                Map<String, Long> hrMap = hourlyMs.get(hr);
                                if (hrMap == null) {
                                    hrMap = new HashMap<String, Long>();
                                    hourlyMs.put(hr, hrMap);
                                }
                                Long hrPrev = hrMap.get(label);
                                hrMap.put(label, (hrPrev == null ? 0L : hrPrev) + dur);
                            }
                        }
                    }
                }

                // Count currently-open foreground app(s) right now (e.g. Snapchat, Instagram, YouTube, etc.)
                Calendar nowCal = Calendar.getInstance();
                int nowMinOfDay = nowCal.get(Calendar.HOUR_OF_DAY) * 60 + nowCal.get(Calendar.MINUTE);
                String activeWinnerLabel = "";
                long activeWinnerTs = 0L;
                for (Map.Entry<String, Long> activeEntry : activeStart.entrySet()) {
                    long sTs = activeEntry.getValue();
                    if (end >= sTs) {
                        long dur = end - sTs;
                        if (dur <= 14400000L) {
                            String label = resolveRealAppLabel(ctx, activeEntry.getKey());
                            if (sTs >= activeWinnerTs) {
                                activeWinnerTs = sTs;
                                activeWinnerLabel = label;
                            }
                            long countedDur = Math.max(dur, 60000L);
                            grandTotalMs += Math.max(dur, 1000L);
                            Long prev = totalsMs.get(label);
                            totalsMs.put(label, (prev == null ? 0L : prev) + countedDur);
                            lastCloseMin.put(label, nowMinOfDay);

                            tmpCal.setTimeInMillis(sTs);
                            int oMin = tmpCal.get(Calendar.HOUR_OF_DAY) * 60 + tmpCal.get(Calendar.MINUTE);
                            Integer prevFo = firstOpenMin.get(label);
                            if (prevFo == null || oMin < prevFo) firstOpenMin.put(label, oMin);

                            int hr = tmpCal.get(Calendar.HOUR_OF_DAY);
                            Map<String, Long> hrMap = hourlyMs.get(hr);
                            if (hrMap == null) {
                                hrMap = new HashMap<String, Long>();
                                hourlyMs.put(hr, hrMap);
                            }
                            Long hrPrev = hrMap.get(label);
                            hrMap.put(label, (hrPrev == null ? 0L : hrPrev) + countedDur);
                        }
                    }
                }
                if (activeWinnerLabel.length() > 0) {
                    latestForegroundApp = activeWinnerLabel;
                }
            }

            // 2. Always query dedicated fresh 60-minute window to beat Android's daily queryEvents buffer cap
            //    (keeps long Instagram Reels / YouTube sessions live even without touching screen)
            long recentStart = Math.max(start, end - 3600000L);
            UsageEvents recentEvents = usm.queryEvents(recentStart, end);
            String recentWinnerLabel = "";
            long recentWinnerTs = 0L;
            Map<String, Long> recentSessionActive = new HashMap<String, Long>();
            if (recentEvents != null) {
                UsageEvents.Event rev = new UsageEvents.Event();
                Map<String, Long> recentActive = new HashMap<String, Long>();
                while (recentEvents.hasNextEvent()) {
                    recentEvents.getNextEvent(rev);
                    int rType = rev.getEventType();
                    long rTs = rev.getTimeStamp();
                    if (rType == EVENT_SCREEN_NON_INTERACTIVE || rType == EVENT_KEYGUARD_SHOWN) {
                        recentActive.clear();
                        recentSessionActive.clear();
                        if (rTs > latestCloseOrHomeTs) latestCloseOrHomeTs = rTs;
                        continue;
                    }
                    String rPkg = rev.getPackageName();
                    if (isLauncherPkg(rPkg) && rType == UsageEvents.Event.MOVE_TO_FOREGROUND) {
                        recentActive.clear();
                        if (rTs > latestHomeFgTs) latestHomeFgTs = rTs;
                        if (rTs > latestCloseOrHomeTs) latestCloseOrHomeTs = rTs;
                        continue;
                    }
                    if (isSystemNoisePkg(rPkg)) continue;
                    if (rType == UsageEvents.Event.MOVE_TO_FOREGROUND) {
                        recentActive.put(rPkg, rTs);
                        if (rTs >= switchWindowCutoff) {
                            recentSessionActive.put(rPkg, rTs);
                        }
                        if (rTs > latestAnyAppFgTs) latestAnyAppFgTs = rTs;
                        String rLabel = resolveRealAppLabel(ctx, rPkg);
                        latestStartMsByLabel.put(rLabel, rTs);
                        if (rTs >= recentWinnerTs) {
                            recentWinnerTs = rTs;
                            recentWinnerLabel = rLabel;
                        }
                        Calendar rCal = Calendar.getInstance();
                        rCal.setTimeInMillis(rTs);
                        int rMin = rCal.get(Calendar.HOUR_OF_DAY) * 60 + rCal.get(Calendar.MINUTE);
                        if (!firstOpenMin.containsKey(rLabel)) firstOpenMin.put(rLabel, rMin);
                        lastCloseMin.put(rLabel, rMin);
                        if (!totalsMs.containsKey(rLabel)) totalsMs.put(rLabel, 60000L);
                    } else if (rType == EVENT_ACTIVITY_DESTROYED) {
                        recentActive.remove(rPkg);
                        recentSessionActive.remove(rPkg);
                        if (rTs > latestCloseOrHomeTs) latestCloseOrHomeTs = rTs;
                    } else if (rType == UsageEvents.Event.MOVE_TO_BACKGROUND || rType == EVENT_ACTIVITY_STOPPED) {
                        recentActive.remove(rPkg);
                        if (rTs >= switchWindowCutoff) {
                            recentSessionActive.put(rPkg, Math.max(rTs, recentSessionActive.containsKey(rPkg) ? recentSessionActive.get(rPkg) : 0L));
                        }
                        if (rTs > latestCloseOrHomeTs) latestCloseOrHomeTs = rTs;
                    }
                }
                boolean idleOnHome = latestHomeFgTs > latestAnyAppFgTs && (end - latestHomeFgTs) >= 25000L && recentActive.isEmpty();
                if (screenInteractive && !idleOnHome) {
                    for (Map.Entry<String, Long> sa : recentSessionActive.entrySet()) {
                        long sTs = sa.getValue();
                        if (sTs >= switchWindowCutoff) {
                            String sLabel = resolveRealAppLabel(ctx, sa.getKey());
                            openOnScreenMsByLabel.put(sLabel, sTs);
                            if (!totalsMs.containsKey(sLabel)) totalsMs.put(sLabel, 60000L);
                        }
                    }
                    for (Map.Entry<String, Long> ra : recentActive.entrySet()) {
                        long sTs = ra.getValue();
                        String rLabel = resolveRealAppLabel(ctx, ra.getKey());
                        latestStartMsByLabel.put(rLabel, sTs);
                        openOnScreenMsByLabel.put(rLabel, sTs);
                        if (sTs >= recentWinnerTs) {
                            recentWinnerTs = sTs;
                            recentWinnerLabel = rLabel;
                        }
                        Calendar nowCal2 = Calendar.getInstance();
                        int curM = nowCal2.get(Calendar.HOUR_OF_DAY) * 60 + nowCal2.get(Calendar.MINUTE);
                        lastCloseMin.put(rLabel, curM);
                        if (!totalsMs.containsKey(rLabel)) totalsMs.put(rLabel, Math.max(60000L, end - sTs));
                    }
                }
            }
            if (!screenInteractive || openOnScreenMsByLabel.isEmpty()) {
                latestForegroundApp = "";
            } else if (recentWinnerLabel.length() > 0) {
                latestForegroundApp = recentWinnerLabel;
                latestFgEventTs = recentWinnerTs;
            }

            // 3. Cross-check INTERVAL_DAILY UsageStats strictly for cumulative daily totals (NEVER revive closed background apps as Live!)
            List<UsageStats> stats = usm.queryUsageStats(UsageStatsManager.INTERVAL_DAILY, start, end);
            if (stats == null || stats.isEmpty()) {
                stats = usm.queryUsageStats(UsageStatsManager.INTERVAL_BEST, Math.max(start, end - 3600000L), end);
            }
            if (stats != null) {
                long statsWinnerTs = 0L;
                String statsWinnerLabel = "";
                for (UsageStats s : stats) {
                    long fg = s.getTotalTimeInForeground();
                    long lastUsed = s.getLastTimeUsed();
                    String pkg = s.getPackageName();
                    if (isSystemNoisePkg(pkg)) continue;
                    boolean recentlyActive = lastUsed >= end - 300000L && lastUsed <= end + 60000L;
                    if (fg < 15000L && !recentlyActive) continue;
                    String label = resolveRealAppLabel(ctx, pkg);
                    long countedFg = Math.max(fg, 60000L);
                    Long existingMs = totalsMs.get(label);
                    if (existingMs == null || countedFg > existingMs) {
                        totalsMs.put(label, countedFg);
                    }
                    if (lastUsed > start && lastUsed <= end + 60000L) {
                        boolean excludeBgSecureComm = !includeSecureCommFloor && "SecureComm".equals(label) && (end - lastUsed) > 25000L;
                        if (!excludeBgSecureComm && lastUsed >= statsWinnerTs) {
                            statsWinnerTs = lastUsed;
                            statsWinnerLabel = label;
                        }
                        Calendar lc = Calendar.getInstance();
                        lc.setTimeInMillis(lastUsed);
                        int cMin = lc.get(Calendar.HOUR_OF_DAY) * 60 + lc.get(Calendar.MINUTE);
                        int oMin = Math.max(0, cMin - (int) Math.max(1L, Math.round(countedFg / 60000.0)));
                        Integer prevFo = firstOpenMin.get(label);
                        if (prevFo == null || oMin < prevFo) firstOpenMin.put(label, oMin);
                        Integer prevLc = lastCloseMin.get(label);
                        if (prevLc == null || cMin > prevLc) lastCloseMin.put(label, cMin);
                    }
                }
                // Only use UsageStats fallback when screen is ON AND an app was actively touched AFTER the last close/home event within 20s
                if (screenInteractive && openOnScreenMsByLabel.isEmpty() && statsWinnerLabel.length() > 0 && statsWinnerTs > latestCloseOrHomeTs && (end - statsWinnerTs) <= 20000L) {
                    latestForegroundApp = statsWinnerLabel;
                    latestFgEventTs = statsWinnerTs;
                    openOnScreenMsByLabel.put(statsWinnerLabel, statsWinnerTs);
                    if (!latestStartMsByLabel.containsKey(statsWinnerLabel)) {
                        latestStartMsByLabel.put(statsWinnerLabel, statsWinnerTs);
                    }
                }
            }

            long recomputedGrandMs = 0L;
            for (Long v : totalsMs.values()) {
                recomputedGrandMs += (v == null ? 0L : v);
            }
            if (recomputedGrandMs > grandTotalMs) grandTotalMs = recomputedGrandMs;

            // Only ensure SecureComm floor when called directly from MainActivity (foreground)
            if (includeSecureCommFloor) {
                Calendar curCal = Calendar.getInstance();
                int curMinOfDay = curCal.get(Calendar.HOUR_OF_DAY) * 60 + curCal.get(Calendar.MINUTE);
                if (!totalsMs.containsKey("SecureComm")) {
                    totalsMs.put("SecureComm", 60000L);
                    grandTotalMs += 60000L;
                }
                if (!firstOpenMin.containsKey("SecureComm")) firstOpenMin.put("SecureComm", Math.max(0, curMinOfDay - 1));
                lastCloseMin.put("SecureComm", curMinOfDay);
                openOnScreenMsByLabel.put("SecureComm", end);
                if (!latestStartMsByLabel.containsKey("SecureComm")) latestStartMsByLabel.put("SecureComm", end - 60000L);
                if (latestForegroundApp.length() == 0) latestForegroundApp = "SecureComm";
            }

            if (latestForegroundApp.length() > 0) {
                if (!openOnScreenMsByLabel.containsKey(latestForegroundApp)) {
                    openOnScreenMsByLabel.put(latestForegroundApp, latestFgEventTs > 0L ? latestFgEventTs : end);
                }
                if (!totalsMs.containsKey(latestForegroundApp)) totalsMs.put(latestForegroundApp, 60000L);
            }

            int currentAppSinceMin = -1;
            int currentAppElapsedMins = 0;
            if (latestForegroundApp.length() > 0) {
                Long liveStart = latestStartMsByLabel.get(latestForegroundApp);
                long refTs = (liveStart != null && liveStart > 0L) ? liveStart : latestFgEventTs;
                if (refTs > 0L && end >= refTs) {
                    Calendar sc = Calendar.getInstance();
                    sc.setTimeInMillis(refTs);
                    currentAppSinceMin = sc.get(Calendar.HOUR_OF_DAY) * 60 + sc.get(Calendar.MINUTE);
                    currentAppElapsedMins = (int) Math.max(1L, Math.round((end - refTs) / 60000.0));
                }
            }

            JSONObject liveAppsObj = new JSONObject();
            Calendar calTmp = Calendar.getInstance();
            int nowMinNow = calTmp.get(Calendar.HOUR_OF_DAY) * 60 + calTmp.get(Calendar.MINUTE);
            for (Map.Entry<String, Long> le : openOnScreenMsByLabel.entrySet()) {
                String lbl = le.getKey();
                Long startTsObj = latestStartMsByLabel.get(lbl);
                long sTs = (startTsObj != null && startTsObj > 0L) ? startTsObj : (le.getValue() != null ? le.getValue() : end - 60000L);
                calTmp.setTimeInMillis(sTs);
                int openM = calTmp.get(Calendar.HOUR_OF_DAY) * 60 + calTmp.get(Calendar.MINUTE);
                int elapsedM = (int) Math.max(1L, Math.round(Math.max(60000L, end - sTs) / 60000.0));

                JSONObject lo = new JSONObject();
                lo.put("openMin", openM);
                lo.put("closeMin", nowMinNow);
                lo.put("elapsedMins", elapsedM);
                lo.put("foreground", lbl.equals(latestForegroundApp));
                liveAppsObj.put(lbl, lo);
            }

            JSONObject root = new JSONObject();
            root.put("permissionRequired", false);
            root.put("date", todayLocalDate);
            root.put("source", "android_apk");
            root.put("totalScreenMinutes", Math.max(0, Math.round(grandTotalMs / 60000.0)));
            root.put("recentAppsCount", liveAppsObj.length());
            root.put("liveApps", liveAppsObj);
            if (latestForegroundApp.length() > 0) {
                root.put("currentApp", latestForegroundApp);
                if (currentAppSinceMin >= 0) {
                    root.put("currentAppSinceMin", currentAppSinceMin);
                    root.put("currentAppElapsedMins", currentAppElapsedMins);
                }
            }

            JSONObject appObj = new JSONObject();
            for (Map.Entry<String, Long> entry : totalsMs.entrySet()) {
                long msVal = entry.getValue();
                boolean isLiveEntry = liveAppsObj.has(entry.getKey());
                long mins = (msVal >= 15000L || isLiveEntry) ? Math.max(1L, Math.round(msVal / 60000.0)) : 0L;
                if (mins > 0) appObj.put(entry.getKey(), mins);
            }
            root.put("appBreakdown", appObj);

            JSONObject timingsObj = new JSONObject();
            for (Map.Entry<String, Long> entry : totalsMs.entrySet()) {
                String k = entry.getKey();
                Integer fo = firstOpenMin.get(k);
                Integer lc = lastCloseMin.get(k);
                if (fo == null && lc == null) continue;
                int oVal = fo != null ? fo : lc;
                int cVal = lc != null ? lc : fo;
                JSONObject pair = new JSONObject();
                pair.put("openMin", oVal);
                pair.put("closeMin", cVal);
                timingsObj.put(k, pair);
            }
            root.put("appTimings", timingsObj);

            JSONObject hourlyObj = new JSONObject();
            for (Map.Entry<Integer, Map<String, Long>> hrEntry : hourlyMs.entrySet()) {
                JSONObject hrMapObj = new JSONObject();
                for (Map.Entry<String, Long> appEntry : hrEntry.getValue().entrySet()) {
                    long mins = Math.round(appEntry.getValue() / 60000.0);
                    if (mins > 0) hrMapObj.put(appEntry.getKey(), mins);
                }
                if (hrMapObj.length() > 0) {
                    hourlyObj.put(String.valueOf(hrEntry.getKey()), hrMapObj);
                }
            }
            root.put("hourlyBreakdown", hourlyObj);

            return root.toString();
        } catch (Exception e) {
            return "{\"permissionRequired\":false,\"totalScreenMinutes\":0,\"appBreakdown\":{},\"hourlyBreakdown\":{}}";
        }
    }
}
