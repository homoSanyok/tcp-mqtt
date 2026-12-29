export const useLocalNativeHost = import.meta.env.MODE === 'development' && !import.meta.env.WXT_NATIVE_HOST_RELEASE_TAG;

export const nativeHostName = useLocalNativeHost ? 'com.tcp_mqtt.dev_host' : 'com.tcp_mqtt.verified_host';
