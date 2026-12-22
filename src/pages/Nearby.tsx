import React, { useState, useMemo, useEffect } from 'react';
import { useHistory } from 'react-router-dom';
import BottomNav from '../components/BottomNav';
import EmptyDeals from '../components/EmptyDeals';
import InfiniteScrollSentinel from '../components/InfiniteScrollSentinel';
import { LOCATIONS, getLocation, USER_LOCATION , geoName } from '../data/mock';
import { useApp } from '../context/AppContext';
import { useNearbyDeals } from '../hooks/useNearbyDeals';
import { MapContainer, TileLayer, Marker, Popup, useMap, Circle, Polygon } from 'react-leaflet';
import L from 'leaflet';
import { getDistance } from '../utils/helpers';
import { REGIONS, CITIES } from '../data/mock';
import { dealService } from '../services/dealService';
import { CATEGORIES } from '../data/mock';
import { thumbUrl, imgFallback, thumbSrcSet } from '../utils/thumb';
import SearchInput from '../components/SearchInput';
import { TAKI_TILE_URL, TAKI_TILE_ATTRIBUTION, TAKI_TILE_MAX_ZOOM } from '../utils/leafletSetup';   // v14.63 — تنسيق ليفلت وصور الدبّوس والبلاطات: مصدر واحد
import MapAutoResize from '../components/MapAutoResize';   // v14.63 — إعادة قياس الخريطة عند تغيّر حجم حاويتها
import { useBandSurface } from '../utils/statusBand';

/**
 * Live-follow controller. The old version called `map.flyTo(center, 12)` on
 * every position change, which (a) snapped the zoom back to 12 each time and
 * (b) animated a fresh fly on every GPS tick — so driving felt like the map
 * never kept up. Now: pick a street-level zoom ONCE, then `panTo` the user
 * on each fix keeping their zoom, so the map tracks them smoothly as they
 * walk/drive. If the user drags the map we pause following (so they can
 * explore); the floating 📍 button flips `follow` back on and re-centers.
 */
const FollowController = ({
    lat, lng, follow, onUserDrag, initZoom = 15,
}: { lat: number; lng: number; follow: boolean; onUserDrag: () => void; initZoom?: number }) => {
    const map = useMap();
    const didInit = React.useRef(false);

    useEffect(() => {
        const onDrag = () => onUserDrag();
        map.on('dragstart', onDrag);
        const t = setTimeout(() => map.invalidateSize(), 0);
        return () => { map.off('dragstart', onDrag); clearTimeout(t); };
    }, [map, onUserDrag]);

    useEffect(() => {
        if (!lat || !lng) return;
        if (!didInit.current) {
            didInit.current = true;
            map.setView([lat, lng], initZoom);
            return;
        }
        if (follow) {
            map.setView([lat, lng], map.getZoom() || 15, { animate: true, duration: 0.5 });
        }
    }, [lat, lng, follow, map]);

    return null;
};

/**
 * v12.61 (طلب ناصر المتكرر) — عند اختيار منطقة/مدينة/مكان من الفلاتر كانت
 * الخريطة تبقى جامدة: القوائم تحدّث الإحداثيات لكن FollowController يتجاهلها
 * لأن المتابعة مطفأة. هذا المتحكم يطير بالخريطة لأي هدف تختاره القوائم.
 */
const FlyController = ({ target }: { target: { lat: number; lng: number; zoom: number; key: number } | null }) => {
    const map = useMap();
    useEffect(() => {
        if (!target || !Number.isFinite(target.lat) || !Number.isFinite(target.lng)) return;
        // flyTo على خريطة بلا مقاس (مخفية/لسه بتتركب) يرمي Invalid LatLng NaN
        // ويسقط الصفحة كاملة في ErrorBoundary — invalidateSize أولاً، وflyTo فقط
        // عندما يكون للحاوية مقاس فعلي، وإلا setView بلا أنيميشن (لا يحتاج مقاساً).
        const go = () => {
            try {
                map.invalidateSize();
                const s = map.getSize();
                if (s.x > 0 && s.y > 0) {
                    map.flyTo([target.lat, target.lng], target.zoom, { duration: 1.1 });
                } else {
                    map.setView([target.lat, target.lng], target.zoom, { animate: false });
                }
            } catch {
                try { map.setView([target.lat, target.lng], target.zoom, { animate: false }); } catch { /* ignore */ }
            }
        };
        const t = setTimeout(go, 50);
        return () => clearTimeout(t);
    }, [target?.key]);
    return null;
};

/**
 * دبّوس «موقعي» الذهبي (v13.79 — طلب ناصر: «أريده بلون ذهب عشان أميّز بينه
 * وبين المواقع»). دبابيس العروض تبقى دبابيس Leaflet الزرقاء المعتادة، فيصير
 * الفرق لوناً وشكلاً معاً: قرص ذهبي بإطار أبيض وهالة نابضة، لا دبّوس مدبّب.
 *
 * `divIcon` (HTML خالص) لا صورة: لا ملف يُحمَّل من الشبكة، ويرث حدّة الشاشة
 * أياً كانت كثافتها — ونفس أسلوب دبابيس فروع المتجر في StoreBranchesMap.
 */
const MY_LOCATION_ICON = L.divIcon({
    className: 'taki-me-pin-wrap',
    html: '<span class="taki-me-pin"><span class="taki-me-pin__halo"></span><span class="taki-me-pin__dot"></span></span>',
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    popupAnchor: [0, -18],
});

const generateCirclePoints = (lat: number, lng: number, radiusKm: number, numPoints: number = 64) => {
    const points: [number, number][] = [];
    const kmPerLat = 111.32;
    const kmPerLng = 111.32 * Math.cos(lat * Math.PI / 180);

    for (let i = 0; i <= numPoints; i++) {
        const angle = (i * 2 * Math.PI) / numPoints;
        const dLat = (radiusKm * Math.sin(angle)) / kmPerLat;
        const dLng = (radiusKm * Math.cos(angle)) / kmPerLng;
        points.push([lat + dLat, lng + dLng]);
    }
    return points;
};

const Nearby: React.FC = () => {
    const history = useHistory();
    const bandRef = useBandSurface();   // v17.30 — لوحُ شريط الحالة يرسم طلاءَ الرأس
    const { language, customAlert, topLocation, storeProfiles, followedMerchants, setFollowMerchant, blockedMerchants, liveLocation, locationIsFresh, locationPermission, requestLiveLocation, favorites, toggleFavorite } = useApp();

    // Deep-link filters (Telegram bot opens /nearby?lat&lng&radius&region&city&mall&cat).
    // The bot's Nearby page + smart-alert radius preview reuse THIS exact map so the
    // owner sees the same light-circle (inside radius) / dark-mask (outside). v11.76
    const urlParams = useMemo(() => {
        const p = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
        const numOf = (k: string) => { const v = parseFloat(p.get(k) || ''); return Number.isFinite(v) ? v : null; };
        const mall = p.get('mall') || '';
        let city = p.get('city') || '';
        let region = p.get('region') || '';
        if (mall && !city) { const l = LOCATIONS.find(x => x.id === mall); if (l) city = l.cityId; }
        if (city && !region) { const c = CITIES.find(x => x.id === city); if (c) region = c.regionId; }
        let centerLat = numOf('lat'), centerLng = numOf('lng');
        if (centerLat == null || centerLng == null) {
            const l = mall ? LOCATIONS.find(x => x.id === mall) : null;
            const c = (!l && city) ? CITIES.find(x => x.id === city) : null;
            const r = (!l && !c && region) ? REGIONS.find(x => x.id === region) : null;
            const src = l || c || r;
            if (src && (src as any).lat) { centerLat = (src as any).lat; centerLng = (src as any).lng; }
        }
        const radius = numOf('radius');
        const initRadius = radius != null ? radius : (region && !city && !mall ? 0 : 30);
        const hasGeo = numOf('lat') != null && numOf('lng') != null;
        const hasFilter = hasGeo || !!region || !!city || !!mall || !!p.get('cat') || radius != null;
        return { centerLat, centerLng, initRadius, region, city, mall, cat: p.get('cat') || '', hasFilter };
    }, []);

    // v13.79 — نبدأ من موقع المستخدم المعروف (حيّ أو مستعاد من ذاكرة الجهاز)
    // لا من الرياض الافتراضية: يختفي وميض «خريطة الرياض» عند الفتح، ولا يُهدر
    // استعلام جوار على مركز خاطئ قبل أن يصحّحه أول تثبيت.
    const [userLat, setUserLat] = useState(urlParams.centerLat ?? liveLocation?.lat ?? USER_LOCATION.lat);
    const [userLng, setUserLng] = useState(urlParams.centerLng ?? liveLocation?.lng ?? USER_LOCATION.lng);
    const [userLocationType, setUserLocationType] = useState<'home' | 'work' | 'other' | null>(null);
    // Live-follow: ON by default so the map tracks the user as they move.
    // Dragging the map turns it off (explore freely); the 📍 button re-arms it.
    // OFF when arriving with deep-link filters so the chosen area/radius stays put.
    const [followMode, setFollowMode] = useState(!urlParams.hasFilter);
    const [radius, setRadius] = useState(urlParams.initRadius);
    const [searchQuery, setSearchQuery] = useState('');

    const [selectedRegion, setSelectedRegion] = useState(urlParams.region);
    const [selectedCity, setSelectedCity] = useState(urlParams.city);
    // v12.61 — هدف طيران الخريطة عند اختيار منطقة/مدينة/مكان من الفلاتر
    const [flyTarget, setFlyTarget] = useState<{ lat: number; lng: number; zoom: number; key: number } | null>(null);
    const [selectedCategory, setSelectedCategory] = useState(urlParams.cat || 'all');
    const [locationType, setLocationType] = useState('');
    const [selectedLocationId, setSelectedLocationId] = useState(urlParams.mall);
    // «مفتوح الآن» (العروض الحيّة) هو الافتراضي — يخفي عروض المحلات المغلقة حالياً. v11.77
    const [openNow, setOpenNow] = useState(true);

    // Initial zoom so a deep-linked radius circle fits the screen on open.
    const initZoom = useMemo(() => {
        if (!urlParams.hasFilter) return 15;
        const r = urlParams.initRadius;
        if (!r || r <= 0) return urlParams.region && !urlParams.city ? 8 : 11;
        if (r <= 2) return 13; if (r <= 5) return 12; if (r <= 10) return 11;
        if (r <= 20) return 10; if (r <= 50) return 9; return 8;
    }, [urlParams]);

    const isRTL = language === 'ar';
    const locName = topLocation.mall ? (LOCATIONS.find(l => l.id === topLocation.mall)?.name || topLocation.mall) : topLocation.city || topLocation.region || (isRTL ? 'كل المناطق' : 'All Regions');

    // Live geolocation tracking. watchPosition keeps the user marker and
    // distance/ETA pills updating while the user drives. The browser
    // throttles to whatever the OS allows, but we ask for high accuracy
    // and only react if the new fix moved by ≥ 30 m so we don't redraw
    // the list on every GPS jitter.
    // Live position is owned by the app-wide tracker (AppContext): a single
    // watchPosition that follows the shopper everywhere and persists their
    // location to the DB as they move. Here we just mirror it into the map
    // center + marker while "follow" is on, so the map tracks the user
    // second-by-second as they walk/drive. Dragging the map turns follow off
    // (explore freely); the 📍 button re-arms it. If location is already
    // granted the fix simply flows in — we never re-ask.
    useEffect(() => {
        if (liveLocation && followMode) {
            setUserLat(liveLocation.lat);
            setUserLng(liveLocation.lng);
        }
    }, [liveLocation, followMode]);

    /**
     * 🔴 v16.47 (أمرُ ناصر ٢٠ نوفمبر): «في حال الذهاب إلى حولي اجعله يحطّ
     *    لوكيشنه عشان تظهر عروضه».
     *    والمقيسُ قبلها: هذه الشاشةُ **تعكس** الموقعَ ولا تطلبه أبداً. فمن لم
     *    يمنح الإذنَ من قبل يفتح «حولي» فيرى مركزاً افتراضياً لا جواره —
     *    شاشةٌ تبدو فارغةً أو بعيدةً بلا سببٍ ظاهر، وزرُّ 📍 في زاويةٍ قد لا يُنتبه له.
     *
     * 🪤 ويُسأل **مرّةً واحدةً في الجلسة** لا عند كلّ دخول: الطلبُ المتكرّر
     *    يُدرّب المستخدمَ على الرفض الآليّ. و`sessionStorage` لا `localStorage`
     *    عمداً — من رفض اليوم قد يأذن غداً، ومنعُه إلى الأبد ليس من حقّنا.
     * 🪤 ولا يُسأل إن كان الموقعُ معروفاً أصلاً، ولا إن كان الإذنُ مرفوضاً على
     *    مستوى المتصفّح (`denied`): نداءٌ في تلك الحال يفشل صامتاً بلا فائدة.
     */
    useEffect(() => {
        if (liveLocation || locationPermission === 'denied') return;
        try { if (sessionStorage.getItem('taki_nearby_asked') === '1') return; } catch { /* تصفّحٌ خاصّ */ }
        try { sessionStorage.setItem('taki_nearby_asked', '1'); } catch { /* ignore */ }
        void requestLiveLocation();
        // يُطلب عند أوّل دخولٍ للشاشة فقط.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // v13.26 — «حولي» صارت مدفوعة من الخادم على مستوى الفرع.
    // كانت توسّع الفروع وتحسب المسافات في المتصفح على النافذة المُحمّلة، أي أن
    // «أقرب العروض إليك» كانت أقرب ما بين آخر ٣٠ عرضاً — لا أقرب ما حولك فعلاً.
    // الآن القاعدة تقصّ الجوار بمرشّح صندوقي على فهرس الإحداثيات، ثم تحسب
    // المسافة الدقيقة للناجين فقط وترتّب بالأقرب.
    const {
        deals: nearbyDeals, total: nearbyTotal, totalCapped: nearbyCapped,
        hasMore: nearbyHasMore, loadingMore: nearbyLoadingMore, loadMore: nearbyLoadMore,
        // 🔴 v15.85 (صنفُ بلاغ ناصر) — `loading` كان مُصدَّراً من الخطّاف ولا
        //    تقرؤه الصفحة، فتُعلن «لا توجد عروض في هذا النطاق» **قبل أن يردّ
        //    الخادم**. و«لا نعرف بعد» ليست «لا يوجد».
        loading: nearbyLoading,
    } = useNearbyDeals({
        lat: userLat,
        lng: userLng,
        radiusKm: radius,
        query: searchQuery,
        category: selectedCategory,
        region: selectedRegion || null,
        city: selectedCity || null,
        locationId: selectedLocationId || null,
        locType: locationType || null,
        openNow,
        blocked: blockedMerchants,
    });

    // Store-by-name results — same shared engine as Home/DealsList so search
    // is consistent on every page (stores aren't geo-bound, so a name match
    // shows regardless of radius).
    const matchingStores = useMemo(
        () => (searchQuery.trim() ? dealService.matchStores(searchQuery.trim(), storeProfiles, 12) : []),
        [searchQuery, storeProfiles]
    );

    // موقع المستخدم الحقيقي (حيّ أو آخر معروف) — مستقل عن مركز البحث الذي قد
    // ينتقل إلى مدينة أخرى بالفلاتر. v13.79
    const myFix = liveLocation;
    const showSearchCenter = useMemo(() => {
        if (!myFix) return true; // لا نعرف موقعه بعد — نُبقي دبّوس المركز مرجعاً
        return getDistance(myFix.lat, myFix.lng, userLat, userLng) > 0.15; // >١٥٠ م
    }, [myFix?.lat, myFix?.lng, userLat, userLng]);

    const [viewMode, setViewMode] = useState<'both' | 'map' | 'list'>('both');
    
    // Calculate initial map height based on viewMode
    const mapHeight = viewMode === 'map' ? '65vh' : '35vh';

    return (
        <div className="page-content" style={{ background: 'var(--body-bg)', minHeight: '100vh', direction: isRTL ? 'rtl' : 'ltr' }}>
            <div className="premium-bar" ref={bandRef} style={{ paddingBottom: 24 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                    <h1 style={{ fontSize: '1.4rem', fontWeight: 900, color: 'white', margin: 0 }}>
                        {isRTL ? 'خريطة العروض الحصرية 🗺️' : 'Exclusive Deals Map 🗺️'}
                    </h1>
                </div>
                
                <div style={{ background: 'rgba(80, 80, 90, 0.2)', backdropFilter: 'blur(10px)', border: '1px solid rgba(100, 100, 100, 0.15)', padding: '12px 16px', borderRadius: 16, display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span style={{ fontSize: '1.2rem' }}>📍</span>
                    <div style={{ flex: 1 }}>
                        <div style={{ fontSize: '0.75rem', color: 'rgba(150, 150, 150, 0.8)', fontWeight: 800, marginBottom: 2 }}>{isRTL ? 'تصفح العروض في:' : 'Browsing deals in:'}</div>
                        <div style={{ fontSize: '1rem', fontWeight: 900, color: 'white' }}>{locName}</div>
                    </div>
                </div>
            </div>

            <div style={{ padding: '16px 16px 12px' }}>
                <div style={{ background: 'var(--card-bg)', borderRadius: 14, padding: '12px', marginBottom: 12, boxShadow: 'var(--shadow-sm)', border: '1px solid var(--border-color)' }}>
                    <div style={{ fontSize: '0.75rem', fontWeight: 800, marginBottom: 8, color: 'var(--text-primary)' }}>
                        {isRTL ? 'تغيير موقع البحث:' : 'Change Search Location:'}
                    </div>
                    
                    <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 4, scrollbarWidth: 'none', WebkitOverflowScrolling: 'touch' }}>
                        <select className="nb-select" aria-label={isRTL ? 'المنطقة' : 'Region'} 
                            style={{ flexShrink: 0, padding: '4px 8px', borderRadius: 8, border: '1px solid var(--gray-200)', background: 'var(--body-bg)', outline: 'none', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-primary)', height: 30 }}
                            value={selectedRegion}
                            onChange={e => { 
                                const regId = e.target.value;
                                setSelectedRegion(regId); 
                                setSelectedCity(''); 
                                setSelectedLocationId('');
                                if (regId) {
                                    setFollowMode(false); // browsing a chosen area — don't snap back to GPS
                                    setRadius(0); // Show whole region
                                    // v12.61 — منطقة بلا إحداثيات؟ أول مدينة فيها تكفي هدفاً
                                    const reg = REGIONS.find(r => r.id === regId);
                                    const pt = (reg?.lat && reg?.lng) ? { lat: reg.lat, lng: reg.lng } : CITIES.find(c => c.regionId === regId);
                                    if (pt) {
                                        setUserLat(pt.lat);
                                        setUserLng(pt.lng);
                                        setFlyTarget({ lat: pt.lat, lng: pt.lng, zoom: 8, key: Date.now() });
                                    }
                                }
                            }}
                        >
                            <option value="">{isRTL ? 'كل المناطق' : 'All Regions'}</option>
                            {REGIONS.map(r => <option key={r.id} value={r.id}>{geoName(r, language)}</option>)}
                        </select>
                        <select className="nb-select" aria-label={isRTL ? 'المدينة' : 'City'} 
                            style={{ flexShrink: 0, padding: '4px 8px', borderRadius: 8, border: '1px solid var(--gray-200)', background: 'var(--body-bg)', outline: 'none', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-primary)', height: 30 }}
                            value={selectedCity}
                            onChange={e => { 
                                const cityId = e.target.value;
                                setSelectedCity(cityId); 
                                setSelectedLocationId('');
                                if (cityId) {
                                    setFollowMode(false);
                                    setRadius(30); // Default 30km for city
                                    const city = CITIES.find(c => c.id === cityId);
                                    if (city) {
                                        setUserLat(city.lat); setUserLng(city.lng);
                                        setFlyTarget({ lat: city.lat, lng: city.lng, zoom: 11, key: Date.now() }); // v12.61
                                    }
                                }
                            }}
                        >
                            <option value="">{isRTL ? 'كل المدن' : 'All Cities'}</option>
                            {CITIES.filter(c => !selectedRegion || c.regionId === selectedRegion).map(c => <option key={c.id} value={c.id}>{geoName(c, language)}</option>)}
                        </select>
                        <select className="nb-select" aria-label={isRTL ? 'التصنيف' : 'Category'} 
                            style={{ flexShrink: 0, padding: '4px 8px', borderRadius: 8, border: '1px solid var(--gray-200)', background: 'var(--body-bg)', outline: 'none', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-primary)', height: 30 }}
                            value={selectedCategory}
                            onChange={e => setSelectedCategory(e.target.value)}
                        >
                            <option value="all">{isRTL ? 'كل التصنيفات' : 'All Categories'}</option>
                            {CATEGORIES.filter(c => c.id !== 'all').map(c => <option key={c.id} value={c.id}>{c.emoji} {isRTL ? c.ar : c.en}</option>)}
                        </select>
                        <select className="nb-select" aria-label={isRTL ? 'نوع المكان' : 'Place type'} 
                            style={{ flexShrink: 0, padding: '4px 8px', borderRadius: 8, border: '1px solid var(--gray-200)', background: 'var(--body-bg)', outline: 'none', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-primary)', height: 30 }}
                            value={locationType}
                            onChange={e => { setLocationType(e.target.value); setSelectedLocationId(''); }}
                        >
                            <option value="">{isRTL ? 'الكل (أنواع)' : 'All Types'}</option>
                            <option value="mall">{isRTL ? 'مول 🛍️' : 'Mall 🛍️'}</option>
                            <option value="market">{isRTL ? 'سوق 🏛️' : 'Market 🏛️'}</option>
                            <option value="store">{isRTL ? 'محل 🏪' : 'Store 🏪'}</option>
                        </select>
                        <select className="nb-select" aria-label={isRTL ? 'المكان' : 'Place'} 
                            style={{ flexShrink: 0, padding: '4px 8px', borderRadius: 8, border: '1px solid var(--gray-200)', background: 'var(--body-bg)', outline: 'none', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-primary)', height: 30 }}
                            value={selectedLocationId}
                            onChange={e => {
                                const locId = e.target.value;
                                setSelectedLocationId(locId);
                                if (locId) {
                                    setFollowMode(false);
                                    const loc = LOCATIONS.find(l => l.id === locId);
                                    if (loc) {
                                        // v12.71 — مواءمة تلقائية: اختيار مكان يضبط مدينته
                                        // ومنطقته فلا يتعارض فلتر منطقة سابق مع المكان (كان
                                        // التعارض يصفّر النتائج بصمت).
                                        const locCity = CITIES.find(c => c.id === loc.cityId);
                                        setSelectedCity(loc.cityId);
                                        if (locCity) setSelectedRegion(locCity.regionId);
                                        setUserLat(loc.lat); setUserLng(loc.lng);
                                        setFlyTarget({ lat: loc.lat, lng: loc.lng, zoom: 14, key: Date.now() }); // v12.61
                                    }
                                }
                            }}
                        >
                            <option value="">{isRTL ? 'اختر المكان...' : 'Select Place...'}</option>
                            {/* v12.71 — القائمة تحترم المنطقة المختارة حتى بلا مدينة: كانت
                                تعرض أماكن كل السعودية فيختار المستخدم مولاً خارج منطقته
                                وتصير النتيجة صفراً. */}
                            {LOCATIONS.filter(l => {
                                if (selectedCity) { if (l.cityId !== selectedCity) return false; }
                                else if (selectedRegion) {
                                    const lc = CITIES.find(c => c.id === l.cityId);
                                    if (!lc || lc.regionId !== selectedRegion) return false;
                                }
                                return !locationType || l.type === locationType;
                            }).map(l => (
                                <option key={l.id} value={l.id}>{geoName(l, language)}</option>
                            ))}
                        </select>
                    </div>
                </div>

                <div style={{ marginBottom: 12 }}>
                    <SearchInput
                        value={searchQuery}
                        onChange={setSearchQuery}
                        placeholder={isRTL ? "البحث عن عرض، مول، محل..." : "Search deal, mall, store..."}
                        style={{ width: '100%', padding: '10px 14px', borderRadius: 12, border: '1.5px solid var(--border-color)', background: 'var(--card-bg)', color: 'var(--text-primary)', outline: 'none', fontWeight: 700, boxShadow: 'var(--shadow-sm)', fontSize: '0.85rem' }}
                    />
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'nowrap', overflowX: 'auto', scrollbarWidth: 'none', paddingBottom: 6 }}>
                    <label style={{ fontSize: '0.78rem', fontWeight: 900, color: 'var(--primary)', whiteSpace: 'nowrap' }}>
                        🎯 {isRTL ? 'في حدود:' : 'Within:'}
                    </label>
                    <select className="nb-select" aria-label={isRTL ? 'نطاق البحث' : 'Search radius'} value={radius} onChange={e => setRadius(Number(e.target.value))}
                        style={{ background: 'rgba(16, 185, 129, 0.12)', border: '1.5px solid var(--primary)', color: 'var(--primary)', padding: '6px 10px', borderRadius: 10, fontSize: '0.8rem', fontWeight: 900, minHeight: 32 }}>
                        <option value={0}>{isRTL ? 'الكل 🌍' : 'All 🌍'}</option>
                        <option value={1}>1 {isRTL ? 'كم' : 'km'}</option>
                        <option value={2}>2 {isRTL ? 'كم' : 'km'}</option>
                        <option value={5}>5 {isRTL ? 'كم' : 'km'}</option>
                        <option value={10}>10 {isRTL ? 'كم' : 'km'}</option>
                        <option value={20}>20 {isRTL ? 'كم' : 'km'}</option>
                        <option value={30}>30 {isRTL ? 'كم' : 'km'}</option>
                        <option value={50}>50 {isRTL ? 'كم' : 'km'}</option>
                        <option value={100}>100 {isRTL ? 'كم' : 'km'}</option>
                    </select>
                    <span style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--text-secondary, var(--gray-400))', whiteSpace: 'nowrap' }}>
                        {nearbyTotal.toLocaleString('en-US')}{nearbyCapped ? '+' : ''} {isRTL ? 'عرض' : 'deals'}
                    </span>
                    <div style={{ flex: 1, minWidth: 10 }} />
                    <button onClick={async () => {
                        // Turn on the app-wide live tracker (Safari-safe, never hangs).
                        // It persists the fix to the account and keeps following the
                        // user; the map mirrors `liveLocation` via the effect above.
                        const ok = await requestLiveLocation();
                        if (ok) {
                            // Tapping "My Location" implies "show me what's around ME" —
                            // drop any manual region/city/mall selection so the radius
                            // does the work (otherwise an old "Makkah" filter yields 0).
                            setSelectedRegion('');
                            setSelectedCity('');
                            setSelectedLocationId('');
                            setLocationType('');
                            setRadius(30);
                            setFollowMode(true); // re-arm live follow
                            customAlert(isRTL ? '✅ تم تفعيل موقعك المباشر — الخريطة تتابعك الآن' : '✅ Live location on — the map now follows you');
                        } else {
                            customAlert(isRTL ? '📍 فعّل إذن الموقع من إعدادات المتصفح لعرض الأقرب إليك' : '📍 Enable location permission to see what\'s nearest you');
                        }
                    }} style={{ background: 'var(--primary)', color: 'white', border: 'none', padding: '8px 16px', borderRadius: 12, fontSize: '0.85rem', fontWeight: 800, whiteSpace: 'nowrap', minHeight: 44 }}>
                        {isRTL ? 'موقعي 📍' : 'My Location 📍'}
                    </button>
                </div>
                
                {/* Open-now filter (default ON) — العروض الحيّة من المحلات المفتوحة الآن */}
                <div style={{ display: 'flex', gap: 6, marginTop: 8, background: 'var(--chip-inactive-bg)', padding: 5, borderRadius: 18 }}>
                    <button onClick={() => setOpenNow(true)} className={`segment-chip${openNow ? ' active' : ''}`}>🟢 {isRTL ? 'المفتوحة الآن' : 'Open now'}</button>
                    <button onClick={() => setOpenNow(false)} className={`segment-chip${!openNow ? ' active' : ''}`}>🏪 {isRTL ? 'جميع المحلات' : 'All shops'}</button>
                </div>

                {/* View Mode Toggle */}
                <div style={{ display: 'flex', gap: 6, marginTop: 8, background: 'var(--chip-inactive-bg)', padding: 5, borderRadius: 18 }}>
                    <button onClick={() => setViewMode('both')} className={`segment-chip${viewMode === 'both' ? ' active' : ''}`}>{isRTL ? 'خريطة وقائمة' : 'Map & List'}</button>
                    <button onClick={() => setViewMode('map')}  className={`segment-chip${viewMode === 'map'  ? ' active' : ''}`}>{isRTL ? 'الخريطة فقط' : 'Map Only'}</button>
                    <button onClick={() => setViewMode('list')} className={`segment-chip${viewMode === 'list' ? ' active' : ''}`}>{isRTL ? 'القائمة فقط' : 'List Only'}</button>
                </div>
            </div>

            {/* Hybrid Map View */}
            {viewMode !== 'list' && (
            <div
                className="animate-fade-in"
                style={{
                    height: mapHeight,
                    margin: '0 16px',
                    borderRadius: 24,
                    overflow: 'hidden',
                    boxShadow: '0 8px 30px rgba(0,0,0,0.1)',
                    // When the list isn't rendered below, the map is the last
                    // element on the page — leave enough room for the fixed
                    // BottomNav (≈ 64 px + safe-area). Otherwise a 24 px
                    // breather is plenty since the list provides its own
                    // bottom padding.
                    // Bigger floor for map-only since nothing sits under it; in
                    // hybrid mode the list provides its own padding-bottom.
                    marginBottom: viewMode === 'map' ? 'calc(env(safe-area-inset-bottom, 0px) + 120px)' : 24,
                    transition: 'height 0.3s ease',
                    position: 'relative',
                }}
            >
                <MapContainer center={[userLat, userLng]} zoom={15}  style={{ height: '100%', width: '100%' }}>
                    <MapAutoResize />
                    <FollowController lat={userLat} lng={userLng} follow={followMode} onUserDrag={() => setFollowMode(false)} initZoom={initZoom} />
                    <FlyController target={flyTarget} />
                    <TileLayer
                                        url={TAKI_TILE_URL}
                                        maxZoom={TAKI_TILE_MAX_ZOOM}
                                        attribution={TAKI_TILE_ATTRIBUTION}
                                    />
                    
                    {/* Visual Mask for Selection */}
                    {(radius > 0 || selectedRegion || selectedCity) && (
                        <>
                            <Polygon 
                                positions={[
                                    [[ -90, -180 ], [ 90, -180 ], [ 90, 180 ], [ -90, 180 ]], // Outer World
                                    generateCirclePoints(
                                        userLat, 
                                        userLng, 
                                        radius > 0 ? radius : (selectedRegion ? 150 : 30) // Use 150km for Region, 30km for City as visual "All"
                                    ) 
                                ]}
                                pathOptions={{ fillColor: 'var(--dark)', fillOpacity: 0.45, stroke: false }}
                            />
                            <Circle 
                                center={[userLat, userLng]} 
                                radius={(radius > 0 ? radius : (selectedRegion ? 150 : 30)) * 1000} 
                                pathOptions={{ 
                                    color: 'var(--primary)', 
                                    weight: radius > 0 ? 2 : 0, // No border for "All" auto-highlight
                                    fillOpacity: 0.05 
                                }} 
                            />
                        </>
                    )}

                    {/* دبّوسان لا واحد (v13.79): الذهبي = أنت، والأزرق = مركز
                        البحث. قبلها كان دبّوس واحد على مركز البحث مكتوباً عليه
                        «موقعك الحالي» — فيكذب حين تتصفّح مدينة أخرى، ويختفي
                        تمييزك عن دبابيس العروض. مركز البحث لا يُرسم إلا إذا
                        ابتعد عنك فعلاً (أكثر من ١٥٠ م) وإلا تراكب الدبّوسان. */}
                    {myFix && (
                        <Marker position={[myFix.lat, myFix.lng]} icon={MY_LOCATION_ICON} zIndexOffset={1000}>
                            <Popup>
                                {isRTL
                                    ? (locationIsFresh ? '📍 موقعي الآن' : '📍 آخر موقع معروف لي')
                                    : (locationIsFresh ? '📍 My location' : '📍 My last known location')}
                            </Popup>
                        </Marker>
                    )}
                    {showSearchCenter && (
                        <Marker position={[userLat, userLng]}>
                            <Popup>{isRTL ? '🎯 مركز البحث' : '🎯 Search centre'}</Popup>
                        </Marker>
                    )}
                    {nearbyDeals.map(deal => {
                        const d = Number.isFinite(deal.distance) ? deal.distance : 0;
                        const distStr = d < 1 ? `${Math.round(d * 1000)} ${isRTL ? 'م' : 'm'}` : `${d.toFixed(1)} ${isRTL ? 'كم' : 'km'}`;
                        const driveM = Math.max(1, Math.round((d / 35) * 60));
                        const walkM = Math.max(1, Math.round((d / 5) * 60));
                        const dealHref = deal._bId ? `/deal/${deal.id}?loc=${encodeURIComponent(deal._bId)}` : `/deal/${deal.id}`;
                        return (
                            <Marker key={(deal as any)._key || deal.id} position={[deal.lat, deal.lng]}>
                                <Popup>
                                    <div
                                        role="button"
                                        tabIndex={0}
                                        aria-label={deal.itemName}
                                        onClick={() => history.push(dealHref)}
                                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); history.push(dealHref); } }}
                                        style={{ cursor: 'pointer', WebkitTapHighlightColor: 'transparent' }}
                                    >
                                        <strong>{deal.itemName}</strong><br />
                                        {deal._bName ? <><span style={{ color: 'var(--primary)', fontWeight: 700 }}>📍 {deal._bName}</span><br /></> : null}
                                        <span style={{ color: 'var(--danger)', fontWeight: 700 }}>{deal.discountedPrice} {isRTL ? 'ر.س' : 'SAR'}</span><br />
                                        <small>📍 {distStr} · 🚗 {driveM} {isRTL ? 'د' : 'min'}{d <= 1 ? ` · 🚶 ${walkM} ${isRTL ? 'د' : 'min'}` : ''}</small>
                                    </div>
                                </Popup>
                            </Marker>
                        );
                    })}
                </MapContainer>
                {/* Recenter / resume-follow control (Google-Maps style). Lit
                    green while actively following; tap to re-arm after a drag. */}
                <button
                    type="button"
                    aria-label={isRTL ? 'تتبّع موقعي' : 'Follow my location'}
                    onClick={() => setFollowMode(true)}
                    style={{
                        position: 'absolute',
                        insetInlineEnd: 14,
                        bottom: viewMode === 'map' ? 'calc(env(safe-area-inset-bottom, 0px) + 28px)' : 16,
                        zIndex: 1000,
                        width: 46, height: 46, borderRadius: '50%',
                        border: 'none',
                        background: followMode ? 'var(--primary)' : 'var(--card-bg)',
                        color: followMode ? '#fff' : 'var(--primary)',
                        boxShadow: '0 6px 18px rgba(0,0,0,0.28)',
                        fontSize: '1.25rem', fontWeight: 900, cursor: 'pointer',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        WebkitTapHighlightColor: 'transparent',
                    }}
                >
                    {followMode ? '📍' : '🎯'}
                </button>
            </div>
            )}
            
            {/* List View Below Map */}
            {viewMode !== 'map' && (
            <div style={{ padding: '0 16px calc(env(safe-area-inset-bottom, 0px) + 120px)' }}>
                {searchQuery.trim() && matchingStores.length > 0 && (
                    <div style={{ marginBottom: 18 }}>
                        <h2 style={{ fontSize: '1rem', fontWeight: 900, marginBottom: 12, color: 'var(--text-primary)' }}>{isRTL ? 'المتاجر 🏪' : 'Stores 🏪'}</h2>
                        <div style={{ display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 4 }} className="hide-scrollbar">
                            {matchingStores.map((store: any) => {
                                const isFollowed = followedMerchants.includes(store.id);
                                return (
                                    <div
                                        key={store.id}
                                        role="button"
                                        tabIndex={0}
                                        aria-label={store.shop || store.name}
                                        onClick={() => history.push(`/store/${store.id}`)}
                                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); history.push(`/store/${store.id}`); } }}
                                        style={{ flexShrink: 0, width: 110, background: 'var(--card-bg)', borderRadius: 16, padding: '12px 10px', display: 'flex', flexDirection: 'column', alignItems: 'center', boxShadow: '0 4px 12px rgba(0,0,0,0.03)', border: '1px solid var(--border-color)', cursor: 'pointer', WebkitTapHighlightColor: 'transparent' }}
                                    >
                                        <img src={store.avatar_url || '/logo-mark.png'} alt={store.shop || store.name} style={{ width: 64, height: 64, borderRadius: '50%', objectFit: 'cover', marginBottom: 10, border: '2px solid var(--gray-100)' }} />
                                        <div style={{ fontSize: '0.85rem', fontWeight: 900, color: 'var(--text-primary)', textAlign: 'center', marginBottom: 10, display: '-webkit-box', WebkitLineClamp: 1, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{store.shop || store.name}</div>
                                        <button onClick={(e) => { e.stopPropagation(); setFollowMerchant(store.id, !isFollowed); }} style={{ background: isFollowed ? 'var(--gray-100)' : 'var(--primary)', color: isFollowed ? 'var(--gray-600)' : 'white', border: 'none', borderRadius: 20, padding: '6px 12px', fontSize: '0.75rem', fontWeight: 800, width: '100%' }}>
                                            {isFollowed ? (isRTL ? 'متابع' : 'Following') : (isRTL ? '+ متابعة' : '+ Follow')}
                                        </button>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}
                <h2 style={{ fontSize: '1rem', fontWeight: 900, marginBottom: 16, color: 'var(--text-primary)' }}>
                    {(() => { const n = nearbyLoading ? '…' : `${nearbyTotal.toLocaleString('en-US')}${nearbyCapped ? '+' : ''}`; return isRTL ? `النتائج القريبة (${n})` : `Nearby Results (${n})`; })()}
                </h2>
                {nearbyDeals.length > 0 ? nearbyDeals.map(deal => {
                    // v12.91 — اسم الفرع للعرض متعدد المواقع، وإلا اسم موقع العرض المعروف.
                    const locName = deal._bName || getLocation(deal.locationId)?.name || '';
                    const dealHref = deal._bId ? `/deal/${deal.id}?loc=${encodeURIComponent(deal._bId)}` : `/deal/${deal.id}`;
                    const dist = Number.isFinite(deal.distance) ? deal.distance : 0;
                    const distLabel = dist < 1
                        ? (isRTL ? `${Math.round(dist * 1000)} م` : `${Math.round(dist * 1000)} m`)
                        : (isRTL ? `${dist.toFixed(1)} كم` : `${dist.toFixed(1)} km`);
                    const isVeryClose = dist <= 2;
                    // Travel time estimates. Walking: 5 km/h (1.4 m/s). Driving in a
                    // Saudi city with signals/traffic: ~35 km/h average. Floor at 1 min
                    // so we never render "0 د".
                    const walkMin = Math.max(1, Math.round((dist / 5) * 60));
                    const driveMin = Math.max(1, Math.round((dist / 35) * 60));
                    const showWalk = dist <= 1; // beyond 1 km walking is impractical — car-only badge
                    const walkLabel = isRTL ? `${walkMin} د` : `${walkMin} min`;
                    const driveLabel = isRTL ? `${driveMin} د` : `${driveMin} min`;
                    return (
                        <div
                            key={(deal as any)._key || deal.id}
                            role="button"
                            tabIndex={0}
                            aria-label={deal.itemName}
                            className="nearby-card animate-fade-in"
                            onClick={() => history.push(dealHref)}
                            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); history.push(dealHref); } }}
                            style={{ cursor: 'pointer', background: 'var(--card-bg)', borderRadius: 20, padding: 12, display: 'flex', gap: 15, marginBottom: 12, border: '1px solid var(--border-color)', boxShadow: 'var(--shadow-sm)', WebkitTapHighlightColor: 'transparent', position: 'relative' }}
                        >
                            {/* v14.64 — زرّ الحفظ في «حولي» (طلب ناصر): بطاقات هذه
                                الصفحة خاصّة بها ولا تمرّ بـ`DealCard`، فكان العرض
                                يُحفظ من كل مكانٍ إلا هنا. */}
                            <div style={{ position: 'relative', flexShrink: 0 }}>
                                <img src={thumbUrl(deal.images[0])} srcSet={thumbSrcSet(deal.images[0]) || undefined} sizes="85px" loading="lazy" decoding="async" width={85} height={85} alt={deal.itemName} style={{ width: 85, height: 85, borderRadius: 16, objectFit: 'cover', display: 'block' }}
                                    onError={imgFallback(deal.images[0], '/logo-mark.png')} />
                                <button
                                    onClick={(e) => { e.stopPropagation(); e.preventDefault(); toggleFavorite(deal.id); }}
                                    onKeyDown={(e) => { e.stopPropagation(); }}
                                    aria-label={favorites.includes(deal.id)
                                        ? (isRTL ? 'إزالة من المفضلة' : 'Remove from favorites')
                                        : (isRTL ? 'حفظ في المفضلة' : 'Save to favorites')}
                                    aria-pressed={favorites.includes(deal.id)}
                                    style={{
                                        position: 'absolute', top: -6,
                                        [isRTL ? 'left' : 'right']: -6,
                                        width: 30, height: 30, minWidth: 0, minHeight: 0,
                                        borderRadius: '50%', border: 'none', cursor: 'pointer',
                                        background: favorites.includes(deal.id) ? 'var(--primary)' : 'rgba(255,255,255,0.98)',
                                        color: favorites.includes(deal.id) ? '#fff' : '#334155',
                                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                                        boxShadow: '0 2px 8px rgba(0,0,0,0.22)',
                                    }}
                                >
                                    <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"
                                        fill={favorites.includes(deal.id) ? 'currentColor' : 'none'} stroke="currentColor"
                                        strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                                        <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
                                    </svg>
                                </button>
                            </div>
                             <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                                    <span style={{ fontSize: '0.75rem', color: 'var(--accent)', fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{deal.shopName}</span>
                                    <span style={{
                                        marginInlineStart: 'auto',
                                        background: isVeryClose ? '#10b981' : 'var(--primary)',
                                        color: '#ffffff',
                                        fontSize: '0.75rem',
                                        fontWeight: 900,
                                        padding: '3px 9px',
                                        borderRadius: 999,
                                        whiteSpace: 'nowrap',
                                        boxShadow: '0 1px 4px rgba(0,0,0,0.18)'
                                    }}>📍 {distLabel}</span>
                                </div>
                                <div style={{ fontWeight: 900, fontSize: '0.95rem', marginBottom: 4, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{deal.itemName}</div>
                                {/* v13.08 — «يبدأ من» + شارة الخيارات للأنواع (توحيد مع بطاقة الرئيسية) */}
                                <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6, flexWrap: 'wrap' }}>
                                    {(() => {
                                        const vs = deal.variants || [];
                                        const fromPrice = vs.length ? Math.min(...vs.map(v => v.price)) : deal.discountedPrice;
                                        return (
                                            <>
                                                <span style={{ color: 'var(--danger)', fontWeight: 900, fontSize: '1rem' }}>
                                                    {vs.length
                                                        ? (isRTL ? `يبدأ من ${fromPrice} ر.س` : `From ${fromPrice} SAR`)
                                                        : `${deal.discountedPrice} ${isRTL ? 'ر.س' : 'SAR'}`}
                                                </span>
                                                {/* 🗑 v17.05 (بلاغُ ناصر) — سقط السعرُ السابق المشطوب.
                                                    قاعدةُ ناصر ١١ تمنع أيَّ ادّعاءِ سعر، **والشطبُ منها**:
                                                    هو مقارنةُ «قبل/بعد» بصريّةً بلا كلمة. وكان يظهر على
                                                    كلّ بطاقةٍ في «حولي» وحدها — أمّا `DealCard` فأسقطته
                                                    في v16.79 ولم تُمسّ هذه الشاشةُ لأنها تبني بطاقتها بنفسها. */}
                                                {vs.length > 0 && (
                                                    <span style={{ fontSize: '0.75rem', fontWeight: 900, color: 'var(--primary)', background: 'var(--primary-light)', borderRadius: 999, padding: '2px 7px' }}>
                                                        🧬 {isRTL ? `${vs.length} خيارات` : `${vs.length} versions`}
                                                    </span>
                                                )}
                                            </>
                                        );
                                    })()}
                                </div>
                                <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', marginBottom: locName ? 4 : 0 }}>
                                    <span style={{
                                        background: 'var(--body-bg)',
                                        color: 'var(--text-primary)',
                                        border: '1px solid var(--border-color)',
                                        fontSize: '0.75rem',
                                        fontWeight: 800,
                                        padding: '2px 7px',
                                        borderRadius: 999,
                                        whiteSpace: 'nowrap'
                                    }}>🚗 {driveLabel}</span>
                                    {showWalk && (
                                        <span style={{
                                            background: 'var(--body-bg)',
                                            color: 'var(--text-primary)',
                                            border: '1px solid var(--border-color)',
                                            fontSize: '0.75rem',
                                            fontWeight: 800,
                                            padding: '2px 7px',
                                            borderRadius: 999,
                                            whiteSpace: 'nowrap'
                                        }}>🚶 {walkLabel}</span>
                                    )}
                                </div>
                                {locName && (
                                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                        🏷️ {locName}
                                    </div>
                                )}
                            </div>
                        </div>
                    );
                }) : nearbyLoading ? (
                    Array.from({ length: 6 }).map((_, i) => (
                        <div key={`sk-${i}`} className="taki-skeleton" style={{ height: 112, borderRadius: 18, marginBottom: 12 }} />
                    ))
                ) : (
                    /* v14.63 — كانت تتّهم «النطاق» دائماً، حتى حين يكون السبب
                       فئةً أو مدينةً اختارها المستخدم. و«المفتوحة الآن» مفعّل
                       افتراضياً، فبعد إغلاق المحلات تفرغ القائمة والنطاق بريء.
                       v15.81 — والفروعُ صارت في `EmptyDeals` (نسخةٌ واحدة لثلاث
                       شاشات)، و«النطاق» يبقى صياغةَ هذه الشاشةِ وحدها. */
                    <EmptyDeals
                        isRTL={isRTL}
                        searching={!!searchQuery.trim()}
                        filtered={selectedCategory !== 'all' || !!selectedRegion || !!selectedCity || !!selectedLocationId || !!locationType}
                        openNow={openNow}
                        icon="📍"
                        baseline={{ ar: 'لا توجد عروض في هذا النطاق', en: 'No deals in this radius' }}
                        /* النطاقُ ليس «اختياراً» يُتَّهم في الرسالة (الرسالةُ تقول
                           «في هذا النطاق» أصلاً)، لكنّ إعادةَ الضبط تُعيده إلى ٣٠
                           وتُطفئ «المفتوحة الآن» — فالزرُّ نافعٌ، ويختفي وحده إن
                           لم يبقَ شيءٌ يتغيّر. */
                        canReset={!!searchQuery.trim() || selectedCategory !== 'all' || !!selectedRegion
                            || !!selectedCity || !!selectedLocationId || !!locationType || openNow || radius !== 30}
                        onReset={() => {
                            setSearchQuery('');
                            setSelectedCategory('all');
                            setSelectedRegion('');
                            setSelectedCity('');
                            setSelectedLocationId('');
                            setLocationType('');
                            setOpenNow(false);
                            setRadius(30);
                        }}
                        className="empty-state animate-fade-in"
                        style={{ padding: '60px 20px' }}
                    />
                )}
            </div>
            )}

            <InfiniteScrollSentinel
                hasMore={nearbyHasMore}
                loading={nearbyLoadingMore}
                onLoadMore={nearbyLoadMore}
                isRTL={isRTL}
            />

            <BottomNav />
        </div>
    );
};

export default Nearby;
