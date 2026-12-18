import {
  showDownstreamConnectionErrorToast,
  showHubAdapterConnectionErrorToast,
  showHubConnectionError,
  showHubSpecificErrorMessage,
  showInvalidRobotCredentialsToast,
  showKongConnectionErrorToast,
  showKongConnectionTestErrorToast,
  showKongConsumerConnectionErrorToast,
  showKongDuplicateErrorToast,
  showKongGatewayErrorToast,
  showKongMissingHealthConsumerErrorToast,
  showKongS3BucketErrorToast,
  showNotAuthenticatedToast,
  showProxyErrorToast,
  showRbacPermissionError,
  showWrongRobotIdToast,
} from "~/utils/connection-error-toast";
import { useToast } from "primevue/usetoast";

declare module "nuxt/app" {
  interface NuxtApp {
    $hubApi: typeof $fetch;
  }
}

declare module "vue" {
  interface ComponentCustomProperties {
    $hubApi: typeof $fetch;
  }
}

export default defineNuxtPlugin(() => {
  const { signIn, getSession, data } = useAuth();
  const { shouldRefreshToken, refreshToken } = useAuthRefresh();
  const toast = useToast();

  const config = useRuntimeConfig();
  const idpProvider: string = config.public.idpProvider as string;
  const baseUrl = config.public.hubAdapterUrl as string;

  const hubApi = $fetch.create({
    baseURL: baseUrl,
    timeout: 60000, // matches HA
    async onRequest({ options }) {
      // Cache session data
      let sessionData = data.value;
      if (!sessionData || sessionData.error) {
        await getSession();
        sessionData = data.value;
      }

      if (sessionData?.error) {
        await signIn(idpProvider);
        return;
      } else if (shouldRefreshToken(120)) {
        const refreshStatus = await refreshToken();
        if (!refreshStatus.success) {
          await signIn(idpProvider); // Force sign in again if auto refresh fails
          return;
        }
        sessionData = data.value;
      }

      // Annoying workaround to avoid typescript from complaining - cast to Headers then set explicitly
      if (sessionData && sessionData.accessToken) {
        const headers = options.headers
          ? new Headers(options.headers)
          : new Headers();
        headers.set("Authorization", `Bearer ${sessionData.accessToken}`);
        options.headers = headers;
      } else {
        showNotAuthenticatedToast(toast);
        throw new Error("Not authenticated: no valid session token");
      }
    },
    onRequestError({ error }) {
      console.error(error);
      if (error.name === "TimeoutError" || error.name === "AbortError") {
        showProxyErrorToast(toast);
      }
    },
    async onResponseError({ request, response }) {
      // Handle the response errors
      const errMsg = response._data.detail?.message ?? "no message provided";
      const errSvc = response._data.detail?.service ?? undefined;
      // if (response.status === 401) {
      //   console.warn("User not signed in, returning to login");
      //   await signIn(idpProvider);
      // }
      console.error(response);

      // Catch RBAC permission error
      if (errSvc && errSvc === "Auth" && response.status === 403) {
        showRbacPermissionError(toast, errMsg);
      }

      // Kong connection test errors
      else if (typeof request === "string" && request.includes("kong")) {
        switch (response.status) {
          case 403:
            showKongS3BucketErrorToast(toast, errMsg);
            break;

          case 404:
            showKongMissingHealthConsumerErrorToast(toast, errMsg);
            break;

          case 409:
            showKongDuplicateErrorToast(toast, errMsg);
            break;

          case 502:
            showKongGatewayErrorToast(toast, errMsg);
            break;

          case 503:
            if (errMsg && (errSvc == "FHIR" || errSvc == "S3")) {
              showKongConsumerConnectionErrorToast(toast, errSvc, errMsg);
            } else {
              showKongConnectionErrorToast(toast);
            }
            break;

          default: {
            showKongConnectionTestErrorToast(toast, errMsg);
            break;
          }
        }
      }
      if (response.status === 500) {
        showHubAdapterConnectionErrorToast(toast, errSvc);
      } else if (response.status === 503) {
        const downstreamService = errSvc ?? "needed";
        showDownstreamConnectionErrorToast(toast, downstreamService);
      } else if (response.status === 400) {
        if (response._data.detail.code === "invalid_credentials") {
          showInvalidRobotCredentialsToast(toast);
        } else if (errMsg) {
          showHubSpecificErrorMessage(toast, errMsg);
        } else {
          showWrongRobotIdToast(toast);
        }
      } else if (response.status === 408) {
        showHubConnectionError(toast);
      }
    },
  });

  return {
    provide: {
      hubApi,
    },
  };
});
