// Teknenin içine su girmesin: küpeşte hizasındaki görünmez kapak yalnızca derinlik yazar.
// Sıra: tekne (Geometry) → maske (Geometry+1) → su (Geometry+2). Su, kapağın altında kaldığı için gövde içinde çizilmez;
// teknenin içi (döşeme, denizci) maskeden önce çizildiği için görünür kalır.
Shader "OptiRegata/WaterMask"
{
    SubShader
    {
        Tags { "RenderType" = "Opaque" "RenderPipeline" = "UniversalPipeline" "Queue" = "Geometry+1" }
        Pass
        {
            Name "WaterMask"
            Tags { "LightMode" = "SRPDefaultUnlit" }
            ZWrite On
            ZTest LEqual
            ColorMask 0
            Cull Off
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            struct A { float4 positionOS : POSITION; };
            float4 vert(A i) : SV_POSITION { return TransformObjectToHClip(i.positionOS.xyz); }
            half4 frag() : SV_Target { return 0; }
            ENDHLSL
        }
    }
}
