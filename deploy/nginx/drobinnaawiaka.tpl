server {
    listen      %ip%:%web_port%;
    server_name %domain_idn% %alias_idn%;
    root        %docroot%;
    index       index.html;
    access_log  /var/log/nginx/domains/%domain%.log combined;
    access_log  /var/log/nginx/domains/%domain%.bytes bytes;
    error_log   /var/log/nginx/domains/%domain%.error.log error;

    include %home%/%user%/conf/web/%domain%/nginx.forcessl.conf*;

    # No .well-known location here: HestiaCP's Let's Encrypt challenge is a regex
    # location in the nginx.conf_* include below, and an earlier regex location
    # would win and answer challenges with 404 (issuing/renewal fails).

    # One domain for everything:
    #   /admin, /api, /uploads and the admin panel's own API paths -> Strapi (pm2: drobinnaawiaka-api)
    #   everything else                                           -> Vike SSR site (pm2: drobinnaawiaka-web)
    # www.* and the retired api.* subdomain redirect to the apex.
    set $api_backend http://127.0.0.1:1337;
    set $web_backend http://127.0.0.1:4100;

    # Paystack webhooks are answered on any host, without a redirect (a redirected
    # POST may not be followed). Prefix + ^~ wins over the regex locations below.
    location ^~ /api/webhooks/ {
        proxy_pass         $api_backend;
        proxy_http_version 1.1;
        proxy_set_header   Upgrade            $http_upgrade;
        proxy_set_header   Connection          "upgrade";
        proxy_set_header   Host                $host;
        proxy_set_header   X-Real-IP           $remote_addr;
        proxy_set_header   X-Forwarded-For     $proxy_add_x_forwarded_for;
        proxy_set_header   X-Forwarded-Proto   $scheme;
        proxy_read_timeout 120s;
        proxy_send_timeout 120s;
    }

    # Strapi: public API, media, admin panel and the admin's own API routes
    location ~ ^/(api|uploads|admin|content-manager|content-type-builder|upload|i18n|users-permissions|email|content-releases|review-workflows|drob-dashboard|_health)(/|$) {
        if ($host ~* ^(www|api)\.) { return 301 $scheme://drobinnaawiaka.com$request_uri; }
        proxy_pass         $api_backend;
        proxy_http_version 1.1;
        proxy_set_header   Upgrade            $http_upgrade;
        proxy_set_header   Connection          "upgrade";
        proxy_set_header   Host                $host;
        proxy_set_header   X-Real-IP           $remote_addr;
        proxy_set_header   X-Forwarded-For     $proxy_add_x_forwarded_for;
        proxy_set_header   X-Forwarded-Proto   $scheme;
        proxy_read_timeout 120s;
        proxy_send_timeout 120s;
        # media library uploads
        client_max_body_size 64m;
    }

    location / {
        if ($host ~* ^(www|api)\.) { return 301 $scheme://drobinnaawiaka.com$request_uri; }
        proxy_pass         $web_backend;
        proxy_http_version 1.1;
        proxy_set_header   Upgrade            $http_upgrade;
        proxy_set_header   Connection          "upgrade";
        proxy_set_header   Host                $host;
        proxy_set_header   X-Real-IP           $remote_addr;
        proxy_set_header   X-Forwarded-For     $proxy_add_x_forwarded_for;
        proxy_set_header   X-Forwarded-Proto   $scheme;
        proxy_read_timeout 120s;
        proxy_send_timeout 120s;
        client_max_body_size 10m;
    }

    location /error/ {
        alias %home%/%user%/web/%domain%/document_errors/;
    }

    location ~ /\.ht    { return 404; }
    location ~ /\.svn/  { return 404; }
    location ~ /\.git   { return 404; }
    location ~ /\.hg    { return 404; }
    location ~ /\.bzr/  { return 404; }

    include %home%/%user%/conf/web/%domain%/nginx.conf_*;
}
