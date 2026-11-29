// Opti Regata denizi (URP, WebGL ve telefonda çalışır; HDRP su sistemi gerektirmez).
// Gerstner dalgaları: bileşenler WaterSurface.cs tarafından global dizi olarak verilir ve
// C# WaveModel ile birebir aynı formülü kullanır (tekneler aynı yüzeyde sallanır).
Shader "OptiRegata/Water"
{
    Properties
    {
        _DeepColor ("Derin su", Color) = (0.02, 0.15, 0.30, 1)
        _MidColor ("Açık deniz", Color) = (0.05, 0.30, 0.47, 1)
        _ShallowColor ("Kıyıya yakın", Color) = (0.10, 0.60, 0.64, 1)
        _FoamColor ("Köpük", Color) = (0.95, 0.98, 1, 1)
        _Smoothness ("Parlaklık", Range(0, 1)) = 0.9
        _RippleScale ("Dalgacık ölçeği", Float) = 0.45
    }
    SubShader
    {
        // Geometry+2: teknelerin su maskesinden (Geometry+1) sonra çizilir, gövde içine su girmez.
        Tags { "RenderType" = "Opaque" "RenderPipeline" = "UniversalPipeline" "Queue" = "Geometry+2" }
        Pass
        {
            Name "ForwardLit"
            Tags { "LightMode" = "UniversalForward" }
            Cull Back
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_fog
            #pragma target 3.0
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"

            CBUFFER_START(UnityPerMaterial)
                half4 _DeepColor, _MidColor, _ShallowColor, _FoamColor;
                half _Smoothness;
                float _RippleScale;
            CBUFFER_END

            // WaterSurface.cs'in her karede ayarladığı global değerler
            float4 _OptiWaveA[4];      // dirX, dirZ, k, omega
            float4 _OptiWaveB[4];      // amp, Q, phase, 0
            float _OptiWaveCount;      // kaliteye göre 1..4
            float _OptiTime;           // oyun zamanı (sn)
            float _OptiWind;           // 0..1 rüzgâr şiddeti (dalgacık yoğunluğu)
            float4 _OptiWindDir;       // rüzgârın estiği yön (x, z)
            float _OptiPuffCount;
            float4 _OptiPuffs[16];     // x, z, yarıçap, şiddet·görünürlük (>0 hamle, <0 boşluk)
            float4 _OptiShoreRect;     // x0, z0, 1/genişlik, 1/derinlik
            TEXTURE2D(_OptiShoreTex); SAMPLER(sampler_OptiShoreTex);

            struct Attributes { float4 positionOS : POSITION; };
            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float3 positionWS : TEXCOORD0;
                float3 normalWS : TEXCOORD1;
                float crest : TEXCOORD2;
                float fogFactor : TEXCOORD3;
            };

            void Gerstner(float2 p, out float3 disp, out float3 nrm, out float crest)
            {
                disp = 0; float sx = 0, sy = 0, sz = 0;
                [unroll] for (int i = 0; i < 4; i++)
                {
                    float on = i < _OptiWaveCount ? 1.0 : 0.0;
                    float4 a = _OptiWaveA[i]; float4 b = _OptiWaveB[i];
                    float amp = b.x * on, q = b.y;
                    float th = a.z * (a.x * p.x + a.y * p.y) - a.w * _OptiTime + b.z;
                    float c = cos(th), s = sin(th);
                    disp.x += q * amp * a.x * c;
                    disp.z += q * amp * a.y * c;
                    disp.y += amp * s;
                    float wa = a.z * amp;
                    sx += a.x * wa * c; sz += a.y * wa * c; sy += q * wa * s;
                }
                nrm = normalize(float3(-sx, 1 - sy, -sz));
                crest = sy;
            }

            Varyings vert(Attributes v)
            {
                Varyings o;
                float3 w = TransformObjectToWorld(v.positionOS.xyz);
                float3 d, n; float c;
                Gerstner(w.xz, d, n, c);
                w += d;
                o.positionWS = w;
                o.normalWS = n;
                o.crest = c;
                o.positionCS = TransformWorldToHClip(w);
                o.fogFactor = ComputeFogFactor(o.positionCS.z);
                return o;
            }

            // Doku kullanmadan dalgacık: değer gürültüsü
            float hash21(float2 p) { p = frac(p * float2(123.34, 456.21)); p += dot(p, p + 45.32); return frac(p.x * p.y); }
            float vnoise(float2 p)
            {
                float2 i = floor(p), f = frac(p); float2 u = f * f * (3 - 2 * f);
                return lerp(lerp(hash21(i), hash21(i + float2(1, 0)), u.x), lerp(hash21(i + float2(0, 1)), hash21(i + float2(1, 1)), u.x), u.y);
            }
            // Üç katmanlı ince dalgacık: rüzgâr yönünde uzatılmış (rüzgâr dalgacıkları rüzgâra dik sıralanır)
            float ripples(float2 p)
            {
                float2 w = _OptiWindDir.xy, n = float2(-w.y, w.x);
                float2 q = float2(dot(p, w) * 1.6, dot(p, n));
                float2 flow = float2(_OptiTime, 0);
                float s = _RippleScale;
                return vnoise(q * s + flow * 0.5) * 0.5 + vnoise(q * s * 2.3 - flow * 0.8 + 17.3) * 0.3 + vnoise(q * s * 5.1 + flow * 1.3 + 41.7) * 0.2;
            }

            half4 frag(Varyings i) : SV_Target
            {
                float3 pos = i.positionWS;
                // puflar: hamle koyu ve pürüzlü, boşluk açık ve düz
                float puff = 0;
                for (int k = 0; k < 16; k++)
                {
                    if (k >= _OptiPuffCount) break;
                    float4 pf = _OptiPuffs[k];
                    float2 dd = pos.xz - pf.xy;
                    puff += exp(-dot(dd, dd) / (pf.z * pf.z)) * pf.w;
                }
                float gust = saturate(puff * 3.0), lull = saturate(-puff * 4.0);

                float rough = (0.05 + 0.22 * _OptiWind) * (1 + gust * 1.1 - lull * 0.7);
                float dist = length(_WorldSpaceCameraPos - pos);
                rough *= saturate(1.2 - dist / 900);   // uzakta dalgacık söner (titreme olmasın)
                float e = 0.25, h0 = ripples(pos.xz), hx = ripples(pos.xz + float2(e, 0)), hz = ripples(pos.xz + float2(0, e));
                float3 N = normalize(i.normalWS + float3(-(hx - h0) / e, 0, -(hz - h0) / e) * rough);

                // renk: açıkta lacivert, kıyıya yakın turkuaz
                float2 suv = (pos.xz - _OptiShoreRect.xy) * _OptiShoreRect.zw;
                float shallow = (suv.x > 0 && suv.x < 1 && suv.y > 0 && suv.y < 1) ? SAMPLE_TEXTURE2D(_OptiShoreTex, sampler_OptiShoreTex, suv).r : 0;
                float3 V = normalize(_WorldSpaceCameraPos - pos);
                half3 water = lerp(_DeepColor.rgb, _MidColor.rgb, saturate(1 - V.y * 1.4));
                water = lerp(water, _ShallowColor.rgb, shallow);
                water *= 1 - 0.33 * gust;
                water = lerp(water, water * 1.12 + 0.03, lull * 0.6);

                Light L = GetMainLight();
                float NdotL = saturate(dot(N, L.direction));
                float fresnel = 0.02 + 0.98 * pow(1 - saturate(dot(N, V)), 5);
                float3 R = reflect(-V, N);
                R.y = max(R.y, 0.04); R = normalize(R);   // su yalnızca gökyüzünü yansıtır (ufuk altı zemin rengi lekesi olmasın)
                half3 sky = GlossyEnvironmentReflection(R, 1 - _Smoothness + gust * 0.15, 1);
                half3 col = lerp(water * (0.45 + 0.55 * NdotL) * L.color, sky, fresnel);
                float spec = pow(saturate(dot(R, L.direction)), 64 + 400 * _Smoothness) * (1 - gust * 0.5);
                col += L.color * spec * 1.6;

                // köpük: dalga tepelerinde ve sert rüzgârda
                float foam = saturate((i.crest - 0.28) * 3.5) * (0.4 + 0.6 * h0) + gust * _OptiWind * 0.12 * step(0.82, h0);
                col = lerp(col, _FoamColor.rgb, saturate(foam) * 0.85);

                col = MixFog(col, i.fogFactor);
                return half4(col, 1);
            }
            ENDHLSL
        }
    }
    FallBack Off
}
