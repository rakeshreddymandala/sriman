import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { Analyser } from '@/lib/design/analyser';
import { fs as backdropFS, vs as backdropVS } from '@/lib/design/backdrop-shader';
import { vs as sphereVS } from '@/lib/design/sphere-shader';

interface VoiceReactiveVisualProps {
  elevenLabsAudio?: string | null;
  isAgentSpeaking: boolean;
  onAgentAudioEnd?: () => void;
  onSystemAudioElementReady?: (element: HTMLAudioElement) => void;
  className?: string;
}

export default function VoiceReactiveVisual({ 
  elevenLabsAudio,
  isAgentSpeaking,
  onAgentAudioEnd,
  onSystemAudioElementReady,
  className = '' 
}: VoiceReactiveVisualProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<{
    scene?: THREE.Scene;
    camera?: THREE.PerspectiveCamera;
    renderer?: THREE.WebGLRenderer;
    composer?: EffectComposer;
    sphere?: THREE.Mesh;
    backdrop?: THREE.Mesh;
    analyser?: Analyser;
    animationId?: number;
    audioElement?: HTMLAudioElement;
    rotation?: THREE.Vector3;
    prevTime?: number;
  }>({});

  const [isPlaying, setIsPlaying] = useState(false);

  // Handle agent audio playback and animation
  useEffect(() => {
    console.log("🎨 VoiceReactiveVisual props changed:", {
      elevenLabsAudio,
      isAgentSpeaking,
      audioLength: elevenLabsAudio?.length
    })
    
    if (elevenLabsAudio && isAgentSpeaking) {
      console.log("🎵 Starting agent audio playback and animation...")
      playAgentAudioAndAnimate(elevenLabsAudio);
    } else {
      console.log("🔇 No agent audio to play:", { 
        hasAudio: !!elevenLabsAudio, 
        isAgentSpeaking 
      })
    }
  }, [elevenLabsAudio, isAgentSpeaking]);

  const playAgentAudioAndAnimate = async (audioUrl: string) => {
    try {
      console.log("🎵 Setting up agent audio for animation...", audioUrl.substring(0, 50) + "...")
      setIsPlaying(true);
      
      const audioElement = new Audio(audioUrl);
      const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
      
      console.log("🔊 Audio context created:", audioContext.state)
      
      // Resume audio context if suspended (required for autoplay policies)
      if (audioContext.state === 'suspended') {
        console.log("🔄 Resuming suspended audio context...")
        await audioContext.resume();
        console.log("✅ Audio context resumed:", audioContext.state)
      }
      
      // Setup audio analysis for animation
      const source = audioContext.createMediaElementSource(audioElement);
      const analyser = new Analyser(source);
      
      console.log("📊 Analyser created:", analyser)
      
      // Connect to output so we can hear it
      source.connect(audioContext.destination);
      
      // Store for animation
      sceneRef.current.analyser = analyser;
      sceneRef.current.audioElement = audioElement;
      
      // Add more event listeners for debugging
      audioElement.onloadstart = () => console.log("📡 Audio loading started");
      audioElement.oncanplay = () => console.log("▶️ Audio can play");
      audioElement.onplay = () => console.log("🎵 Audio play event fired");
      audioElement.onpause = () => console.log("⏸️ Audio paused");
      audioElement.onerror = (e) => console.error("❌ Audio error:", e);
      
      // Notify parent component for recording integration
      if (onSystemAudioElementReady) {
        onSystemAudioElementReady(audioElement);
      }
      
      console.log("▶️ Starting audio playback...")
      
      // Play the audio
      await audioElement.play();
      
      console.log("✅ Audio is playing, animation should be active")
      console.log("🎵 Audio state:", {
        paused: audioElement.paused,
        currentTime: audioElement.currentTime,
        duration: audioElement.duration,
        readyState: audioElement.readyState
      })
      
      // Handle audio end
      audioElement.onended = () => {
        setIsPlaying(false);
        console.log('🎵 Agent audio finished');
        if (onAgentAudioEnd) {
          onAgentAudioEnd();
        }
      };
      
    } catch (error) {
      console.error('❌ Error playing agent audio:', error);
      setIsPlaying(false);
    }
  };



  const initScene = () => {
    if (!canvasRef.current) return;

    const canvas = canvasRef.current;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x100c14);

    // Create backdrop
    const backdrop = new THREE.Mesh(
      new THREE.IcosahedronGeometry(10, 5),
      new THREE.RawShaderMaterial({
        uniforms: {
          resolution: { value: new THREE.Vector2(1, 1) },
          rand: { value: 0 },
        },
        vertexShader: backdropVS,
        fragmentShader: backdropFS,
        glslVersion: THREE.GLSL3,
      }),
    );
    backdrop.material.side = THREE.BackSide;
    scene.add(backdrop);

    // Create camera
    const camera = new THREE.PerspectiveCamera(
      75,
      window.innerWidth / window.innerHeight,
      0.1,
      1000,
    );
    camera.position.set(2, -2, 5);

    // Create renderer
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
    });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(window.devicePixelRatio);

    // Create sphere
    const geometry = new THREE.IcosahedronGeometry(1, 10);
    const sphereMaterial = new THREE.MeshStandardMaterial({
      color: 0x000010,
      metalness: 0.5,
      roughness: 0.1,
      emissive: 0x000010,
      emissiveIntensity: 1.5,
    });

    // Add custom shader to sphere material
    sphereMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.time = { value: 0 };
      shader.uniforms.inputData = { value: new THREE.Vector4() };
      shader.uniforms.outputData = { value: new THREE.Vector4() };

      // Store shader reference
      sphereMaterial.userData = { ...sphereMaterial.userData, shader };
      shader.vertexShader = sphereVS;
    };

    const sphere = new THREE.Mesh(geometry, sphereMaterial);
    scene.add(sphere);
    sphere.visible = true; // Make sphere visible immediately

    // Load EXR environment map (but don't wait for it)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    pmremGenerator.compileEquirectangularShader();

    new EXRLoader().load('/piz_compressed.exr', (texture: THREE.Texture) => {
      texture.mapping = THREE.EquirectangularReflectionMapping;
      const exrCubeRenderTarget = pmremGenerator.fromEquirectangular(texture);
      sphereMaterial.envMap = exrCubeRenderTarget.texture;
    });

    // Setup post-processing
    const renderPass = new RenderPass(scene, camera);
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      5,
      0.5,
      0,
    );
    const fxaaPass = new ShaderPass(FXAAShader);

    const composer = new EffectComposer(renderer);
    composer.addPass(renderPass);
    composer.addPass(bloomPass);

    // Handle window resize
    const handleResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      const dPR = renderer.getPixelRatio();
      const w = window.innerWidth;
      const h = window.innerHeight;
      (backdrop.material as THREE.RawShaderMaterial).uniforms.resolution.value.set(w * dPR, h * dPR);
      renderer.setSize(w, h);
      composer.setSize(w, h);
      fxaaPass.material.uniforms['resolution'].value.set(1 / (w * dPR), 1 / (h * dPR));
    };

    window.addEventListener('resize', handleResize);
    handleResize();

    // Store references
    sceneRef.current = {
      scene,
      camera,
      renderer,
      composer,
      sphere,
      backdrop,
      rotation: new THREE.Vector3(0, 0, 0),
      prevTime: 0,
    };

    return () => {
      window.removeEventListener('resize', handleResize);
    };
  };

  useEffect(() => {
    const cleanup = initScene();
    
    // Animation function inside useEffect to avoid dependency issues
    const animate = () => {
      if (!sceneRef.current.sphere || !sceneRef.current.backdrop || !sceneRef.current.composer) {
        sceneRef.current.animationId = requestAnimationFrame(animate);
        return;
      }

      const { sphere, backdrop, camera, composer, rotation } = sceneRef.current;

      const t = performance.now();
      const dt = (t - (sceneRef.current.prevTime || 0)) / (1000 / 60);
      sceneRef.current.prevTime = t;

      // Always update backdrop (for background animation)
      const backdropMaterial = backdrop.material as THREE.RawShaderMaterial;
      backdropMaterial.uniforms.rand.value = Math.random() * 10000;

      // Only animate sphere if we have audio analyser and audio is playing
      const hasAnalyser = !!sceneRef.current.analyser;
      const hasAudioElement = !!sceneRef.current.audioElement;
      const isAudioPlaying = sceneRef.current.audioElement && !sceneRef.current.audioElement.paused;
      
      // Debug: log animation conditions occasionally
      if (Math.random() < 0.005) { // Log ~0.5% of frames
        console.log('🎬 Animation conditions:', {
          hasAnalyser,
          hasAudioElement,
          isAudioPlaying,
          audioCurrentTime: sceneRef.current.audioElement?.currentTime,
          audioPaused: sceneRef.current.audioElement?.paused,
          audioReadyState: sceneRef.current.audioElement?.readyState
        });
      }
      
      if (hasAnalyser && hasAudioElement && isAudioPlaying) {
        // Update audio analysis
        const analyser = sceneRef.current.analyser!;
        analyser.update();
        
        // Debug: log audio data occasionally
        if (Math.random() < 0.01) { // Log ~1% of frames
          console.log('Audio data:', analyser.data[0], analyser.data[1], analyser.data[2]);
        }

        // Update sphere based on audio
        const sphereMaterial = sphere.material as THREE.MeshStandardMaterial;
        if (sphereMaterial.userData?.shader) {
          // Scale sphere based on audio
          sphere.scale.setScalar(1 + (0.2 * analyser.data[1]) / 255);

          // Rotate camera based on audio
          const f = 0.001;
          if (rotation) {
            rotation.x += (dt * f * 0.5 * analyser.data[1]) / 255;
            rotation.z += (dt * f * 0.5 * analyser.data[1]) / 255;
            rotation.y += (dt * f * 0.25 * analyser.data[2]) / 255;

            const euler = new THREE.Euler(rotation.x, rotation.y, rotation.z);
            const quaternion = new THREE.Quaternion().setFromEuler(euler);
            const vector = new THREE.Vector3(0, 0, 5);
            vector.applyQuaternion(quaternion);
            if (camera) {
              camera.position.copy(vector);
              camera.lookAt(sphere.position);
            }
          }

          // Update shader uniforms
          const shader = sphereMaterial.userData.shader;
          shader.uniforms.time.value += (dt * 0.1 * analyser.data[0]) / 255;
          shader.uniforms.inputData.value.set(
            (1 * analyser.data[0]) / 255,
            (0.1 * analyser.data[1]) / 255,
            (10 * analyser.data[2]) / 255,
            0,
          );
          shader.uniforms.outputData.value.set(
            (2 * analyser.data[0]) / 255,
            (0.1 * analyser.data[1]) / 255,
            (10 * analyser.data[2]) / 255,
            0,
          );
        }
      } else {
        // Reset sphere to default state when not playing
        sphere.scale.setScalar(1);
        if (camera) {
          camera.position.set(2, -2, 5);
          camera.lookAt(sphere.position);
        }
      }

      composer.render();
      sceneRef.current.animationId = requestAnimationFrame(animate);
    };
    
    // Start animation loop
    sceneRef.current.animationId = requestAnimationFrame(animate);

    return () => {
      // Cleanup
      if (sceneRef.current.animationId) {
        cancelAnimationFrame(sceneRef.current.animationId);
      }
      
      // Stop any playing audio
      if (sceneRef.current.audioElement) {
        sceneRef.current.audioElement.pause();
        sceneRef.current.audioElement = undefined;
      }
      
      if (cleanup) {
        cleanup();
      }
      
      // Dispose Three.js objects
      if (sceneRef.current.renderer) {
        sceneRef.current.renderer.dispose();
      }
      if (sceneRef.current.composer) {
        sceneRef.current.composer.dispose();
      }
    };
  }, []);

  return (
    <div className={`relative w-full h-full ${className}`}>
      <canvas 
        ref={canvasRef}
        className="w-full h-full absolute inset-0"
        style={{ imageRendering: 'pixelated' }}
      />
    </div>
  );
}