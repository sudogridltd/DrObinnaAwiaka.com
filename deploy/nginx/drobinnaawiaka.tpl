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

    # api.drobinnaawiaka.com -> Strapi (pm2: drobinnaawiaka-api)
    # everything else        -> Vike SSR site (pm2: drobinnaawiaka-web)
    set $api_backend http://127.0.0.1:1337;
    set $web_backend http://127.0.0.1:4100;

    # www -> apex here instead of HestiaCP's "redirect to primary domain", which
    # would also send api.drobinnaawiaka.com to the homepage.
    if ($host ~* ^www\.) {
        return 301 $scheme://drobinnaawiaka.com$request_uri;
    }

    location / {
        set $upstream $web_backend;
        if ($host ~* ^api\.) { set $upstream $api_backend; }
        proxy_pass         $upstream;
        proxy_http_version 1.1;
        proxy_set_header   Upgrade            $http_upgrade;
        proxy_set_header   Connection          "upgrade";
        proxy_set_header   Host                $host;
        proxy_set_header   X-Real-IP           $remote_addr;
        proxy_set_header   X-Forwarded-For     $proxy_add_x_forwarded_for;
        proxy_set_header   X-Forwarded-Proto   $scheme;
        proxy_read_timeout 120s;
        proxy_send_timeout 120s;
        # Strapi media library uploads
        client_max_body_size 64m;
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
